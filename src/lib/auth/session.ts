import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { generateToken, hashToken } from "@/lib/auth/tokens";
import { isProduction } from "@/lib/env";
import type { UserPresence, UserRole } from "@/generated/prisma/client";
import { reportFailure } from "@/lib/report-failure";

/**
 * Session management — the single source of truth for "who is signed in."
 *
 * Every protected route/Server Action/Route Handler must resolve the current
 * user through `getCurrentSession()` (or the `requireSession`/`requireRole`
 * wrappers in `src/lib/auth/authorize.ts`), never by any other means (e.g.
 * trusting a client-supplied role, or assuming middleware already checked —
 * middleware is necessary but not sufficient, see `authorize.ts`).
 */

export const SESSION_COOKIE_NAME = "purity_session";
const HOUR_MS = 60 * 60 * 1000;
/** The longest a session lasts, however busy it is. */
const SESSION_TTL_MS = 12 * HOUR_MS;
/** A patient who chose to stay signed in on their own device. */
const REMEMBERED_TTL_MS = 7 * 24 * HOUR_MS;
const PATIENT_IDLE_MINUTES = 30;
/** How stale `lastSeenAt` may get before it is written again. */
const TOUCH_AFTER_MS = 60 * 1000;

/** Shape returned to callers — deliberately excludes passwordHash and other sensitive columns. */
export interface SessionUser {
  id: string;
  organizationId: string;
  role: UserRole;
  email: string;
  name: string;
  phone: string | null;
  avatarUrl: string | null;
  /** Available / away, shown as a dot on this user's avatar across the shell. */
  presence: UserPresence;
  /**
   * Raw per-person permission exceptions. Kept unparsed here so the session
   * stays a straight projection of the row; read it through
   * `hasPermission`/`effectivePermissions` in `auth/permissions.ts` rather
   * than inspecting it directly.
   */
  permissionOverrides: unknown;
}

/** What `createSession` needs to know about who is signing in. */
export interface SigningInUser {
  id: string;
  role: UserRole;
  organization: { staffIdleMinutes: number };
}

export interface CurrentSession {
  sessionId: string;
  user: SessionUser;
  expiresAt: Date;
  /** Signed out after this many minutes without activity; null means never. */
  idleMinutes: number | null;
}

/**
 * Create a new session for a just-authenticated user: generate a random
 * token, persist a hash of it, and set the httpOnly session cookie on the
 * response. Call this only after password verification has already
 * succeeded (see `src/lib/auth/login.ts`).
 *
 * Everyone is signed out after a stretch without activity and again after 12
 * hours, and the cookie goes when the browser closes. `remember` relaxes that
 * for patients only: a clinic computer showing other people's records must
 * never stay signed in because someone once ticked a box.
 */
export async function createSession(
  user: SigningInUser,
  { remember = false }: { remember?: boolean } = {},
): Promise<void> {
  const isPatient = user.role === "PATIENT";
  const stayIn = remember && isPatient;

  const rawToken = generateToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + (stayIn ? REMEMBERED_TTL_MS : SESSION_TTL_MS));

  await prisma.session.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt,
      idleMinutes: stayIn
        ? null
        : isPatient
          ? PATIENT_IDLE_MINUTES
          : user.organization.staffIdleMinutes,
    },
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "lax",
    path: "/",
    // Server-side expiry still applies either way; this only decides whether
    // the cookie survives a browser restart.
    ...(stayIn ? { expires: expiresAt } : {}),
  });
}

/**
 * Resolve the current request's session + user from the session cookie, or
 * `null` if there is none / it's expired / it's invalid / the account has
 * been deactivated. Deliberately fails closed: any error resolving the
 * session (including "no database connection yet") is treated as "not
 * signed in" rather than thrown, since raw DB errors must never surface to
 * the client as a stack trace (see `/api/health` and the login action for
 * the same principle).
 *
 * Wrapped in `cache` so a page, its layout and its metadata share one lookup
 * per request.
 */
export const getCurrentSession = cache(async (): Promise<CurrentSession | null> => {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);

  try {
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!session) return null;
    const now = Date.now();
    const idleFor = now - session.lastSeenAt.getTime();
    const idledOut = session.idleMinutes !== null && idleFor > session.idleMinutes * 60_000;
    if (session.expiresAt.getTime() <= now || idledOut) {
      // Best-effort cleanup of the finished row; don't fail the request if this errors.
      await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
      return null;
    }
    if (!session.user.isActive) return null;

    if (idleFor > TOUCH_AFTER_MS) {
      await prisma.session
        .updateMany({ where: { id: session.id }, data: { lastSeenAt: new Date(now) } })
        .catch(() => {});
    }

    return {
      sessionId: session.id,
      expiresAt: session.expiresAt,
      idleMinutes: session.idleMinutes,
      user: {
        id: session.user.id,
        organizationId: session.user.organizationId,
        role: session.user.role,
        email: session.user.email,
        name: session.user.name,
        phone: session.user.phone,
        avatarUrl: session.user.avatarUrl,
        presence: session.user.presence,
        permissionOverrides: session.user.permissionOverrides,
      },
    };
  } catch (error) {
    reportFailure("Reading the session", error);
    // No live DB yet (or a transient DB error) — treat as unauthenticated
    // rather than letting a Prisma/connection error bubble up to the client.
    return null;
  }
});

/**
 * Clear the session cookie and invalidate the underlying session record.
 * Returns whose session it was, or null if already signed out.
 */
export async function destroySession(): Promise<{ id: string; organizationId: string } | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  cookieStore.delete(SESSION_COOKIE_NAME);

  if (!rawToken) return null;
  const session = await prisma.session
    .delete({
      where: { tokenHash: hashToken(rawToken) },
      select: { user: { select: { id: true, organizationId: true } } },
    })
    .catch(() => null);
  return session?.user ?? null;
}

/** Portal home path per role — used by login redirect and the root `/` page. */
export function dashboardPathForRole(role: UserRole): string {
  switch (role) {
    case "DENTIST":
      return "/dashboard";
    case "HYGIENIST":
      return "/hygienist/dashboard";
    case "RECEPTIONIST":
      return "/receptionist/dashboard";
    case "PATIENT":
      return "/patient/dashboard";
    case "ADMIN":
      return "/admin/dashboard";
    default:
      return "/login";
  }
}
