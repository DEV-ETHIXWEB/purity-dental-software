import "server-only";
import { prisma } from "@/lib/prisma";
import { hashToken } from "@/lib/auth/tokens";

/**
 * Attempt limits for sign-in and password links.
 *
 * The counters live in Postgres, so a limit holds across every running
 * instance and across deploys. Keys are stored hashed: the table never holds
 * a readable list of who tried to sign in from where.
 */

export interface RateLimitRule {
  max: number;
  windowMs: number;
}

const FIFTEEN_MINUTES = 15 * 60 * 1000;

export const RATE_LIMITS = {
  /** One person mistyping their own password. */
  loginAccountFromAddress: { max: 10, windowMs: FIFTEEN_MINUTES },
  /** One account attacked from many addresses, real or made up. */
  loginAccount: { max: 30, windowMs: FIFTEEN_MINUTES },
  /** One address working through many accounts. High enough for a whole clinic behind one connection. */
  loginAddress: { max: 100, windowMs: FIFTEEN_MINUTES },
  resetAccount: { max: 3, windowMs: FIFTEEN_MINUTES },
  resetAddress: { max: 20, windowMs: FIFTEEN_MINUTES },
  /** Guesses at the current password from an open screen. */
  changePassword: { max: 5, windowMs: FIFTEEN_MINUTES },
  /** Guesses at the date of birth on one invitation. */
  inviteBirthDate: { max: 5, windowMs: 24 * 60 * 60 * 1000 },
  /** "You have a new message" emails to one patient. */
  messageEmail: { max: 1, windowMs: 60 * 60 * 1000 },
} as const satisfies Record<string, RateLimitRule>;

/**
 * Counts one attempt against `key` and says whether it is still allowed.
 *
 * A single statement, so attempts arriving together can't all read the same
 * count and slip through.
 */
export async function hitRateLimit(key: string, rule: RateLimitRule): Promise<boolean> {
  const cutoff = new Date(Date.now() - rule.windowMs);
  const now = new Date();
  const rows = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "rate_limits" ("key", "count", "windowStart")
    VALUES (${hashToken(key)}, 1, ${now})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "rate_limits"."windowStart" <= ${cutoff} THEN 1 ELSE "rate_limits"."count" + 1 END,
      "windowStart" = CASE WHEN "rate_limits"."windowStart" <= ${cutoff} THEN ${now} ELSE "rate_limits"."windowStart" END
    RETURNING "count"
  `;
  return (rows[0]?.count ?? 1) <= rule.max;
}

/** Forgets the attempts counted against `key`. */
export async function clearRateLimit(key: string): Promise<void> {
  await prisma.rateLimit.deleteMany({ where: { key: hashToken(key) } });
}

/** Takes one attempt back, for a shared key where the attempt turned out fine. */
export async function refundRateLimit(key: string): Promise<void> {
  await prisma.rateLimit.updateMany({
    where: { key: hashToken(key), count: { gt: 0 } },
    data: { count: { decrement: 1 } },
  });
}

/**
 * The visitor's network address, from the proxy in front of the app.
 *
 * `x-forwarded-for` is a chain, and each proxy adds the address it saw to the
 * end. Everything before that last entry was sent by the visitor and can say
 * anything, so the last one is the only entry worth counting against.
 */
export function clientAddress(headers: Pick<Headers, "get">): string {
  const chain = headers.get("x-forwarded-for")?.split(",").map((part) => part.trim()).filter(Boolean);
  return chain?.at(-1) ?? "unknown";
}
