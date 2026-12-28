"use server";

import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/auth/password";
import { createSession, dashboardPathForRole } from "@/lib/auth/session";
import {
  RATE_LIMITS,
  clearRateLimit,
  clientAddress,
  hitRateLimit,
  refundRateLimit,
} from "@/lib/auth/rate-limit";
import { safeReturnPath } from "@/lib/auth/return-path";
import { loginSchema } from "@/lib/validation/auth";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { reportFailure } from "@/lib/report-failure";

/**
 * Login Server Action. This is the actual security boundary — the `/login`
 * page's client-side "required" attributes are UX affordances only.
 *
 * Deliberately generic failure messaging throughout: whether the email
 * doesn't exist, the password is wrong, or the account is disabled, the
 * caller sees the same "Invalid email or password." This avoids a
 * user-enumeration leak (an attacker probing which emails have accounts).
 */

export type LoginResult =
  | { status: "success"; redirectTo: string }
  | { status: "error"; message: string }
  | { status: "rate_limited"; message: string };

export async function login(formData: FormData): Promise<LoginResult> {
  const raw = {
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
  };

  // Not part of the credential schema — it carries no security meaning and
  // an absent/garbage value simply means "don't remember" rather than
  // failing the sign-in.
  const remember = formData.get("remember") === "on";

  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid input.",
    };
  }
  const { email, password } = parsed.data;

  const GENERIC_FAILURE = "Invalid email or password.";

  try {
    const address = clientAddress(await headers());
    const accountFromAddress = `login:${address}:${email}`;
    const account = `login:${email}`;
    const fromAddress = `login-address:${address}`;

    // Every counter moves on every attempt, so none can be probed separately.
    const allowed = await Promise.all([
      hitRateLimit(accountFromAddress, RATE_LIMITS.loginAccountFromAddress),
      hitRateLimit(account, RATE_LIMITS.loginAccount),
      hitRateLimit(fromAddress, RATE_LIMITS.loginAddress),
    ]);
    if (allowed.includes(false)) {
      return {
        status: "rate_limited",
        message: "Too many attempts. Please try again in 15 minutes.",
      };
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        organizationId: true,
        role: true,
        isActive: true,
        passwordHash: true,
        organization: { select: { staffIdleMinutes: true } },
      },
    });

    // Always run a bcrypt compare, even when no user was found, using a
    // fixed dummy hash — this keeps response timing similar for
    // "no such email" vs. "wrong password", closing a timing side-channel
    // that would otherwise leak which emails exist.
    const DUMMY_HASH =
      "$2a$12$CwTycUXWue0Thq9StjUM0uJ8i6t0/nD5DzO5U0jV2q1o1r1o1r1o1";
    const isValid = await verifyPassword(
      password,
      user?.passwordHash ?? DUMMY_HASH,
    );

    if (!user || !isValid || !user.isActive) {
      if (user) {
        await writeAuditLog({
          organizationId: user.organizationId,
          // Nobody has proved who they are yet, so there is no actor.
          actorUserId: null,
          action: "auth.login_failed",
          resourceType: "User",
          resourceId: user.id,
          metadata: { reason: isValid ? "account disabled" : "wrong password" },
        });
      }
      return { status: "error", message: GENERIC_FAILURE };
    }

    await createSession(user, { remember });

    await Promise.all([
      clearRateLimit(accountFromAddress),
      clearRateLimit(account),
      refundRateLimit(fromAddress),
      writeAuditLog({
        organizationId: user.organizationId,
        actorUserId: user.id,
        action: "auth.login",
        resourceType: "User",
        resourceId: user.id,
      }),
    ]);

    return {
      status: "success",
      redirectTo: safeReturnPath(formData.get("from")) ?? dashboardPathForRole(user.role),
    };
  } catch (error) {
    reportFailure("login", error);
    // No live database yet (or a transient connection error) — surface a
    // clear, generic "service unavailable" rather than letting a Prisma
    // connection error or stack trace reach the client.
    return {
      status: "error",
      message:
        "Sign-in is temporarily unavailable. Please try again shortly.",
    };
  }
}
