import { z } from "zod";

/**
 * Server-side environment validation.
 *
 * IMPORTANT: this module validates LAZILY (on first call to `getEnv()`),
 * not at import time. Next.js's build (`next build`) statically analyzes
 * and imports route modules while producing the build — if this module
 * threw at import time in an environment with no real `.env` (like this
 * sandbox, or a CI image building before secrets are injected), it would
 * fail the build for routes that merely import auth helpers, even though
 * those routes never actually need the DB/session secret until a real
 * request comes in. Validating lazily means `next build` succeeds, and the
 * app fails fast with a clear error the moment a request actually needs a
 * missing variable at runtime — not before.
 */

/** A blank value in a hosting dashboard means "not set", not "set to nothing". */
const optionalString = z
  .string()
  .trim()
  .transform((value) => value || undefined)
  .optional();

const envSchema = z.object({
  // Needed for nearly everything, but checked by `databaseUrl()` instead of
  // here: pages that don't use the database must open without one.
  DATABASE_URL: optionalString,
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  // Used to build absolute password-reset links (see
  // src/lib/actions/password-reset.ts). `z.string().min(1)` rejects an
  // empty string, not just a missing key, so a misconfigured build-time env
  // (unset var substituted as "") fails fast here instead of silently
  // producing a link with no origin.
  NEXT_PUBLIC_APP_URL: z
    .string()
    .min(1)
    .default("http://localhost:3000"),
  // Everything below is optional. Each feature checks its own values and
  // stays switched off, with the app still working, until they are set.
  /** e.g. smtps://user:password@smtp.example.com:465 */
  SMTP_URL: optionalString,
  /** The sender, e.g. "Bright Smiles Dental <no-reply@example.com>". */
  EMAIL_FROM: optionalString,
  STRIPE_SECRET_KEY: optionalString,
  STRIPE_WEBHOOK_SECRET: optionalString,
  /** Lets the host's scheduler, and nobody else, start the daily jobs. */
  CRON_SECRET: optionalString,
  /** Set by Vercel: the project's own address, without the scheme. */
  VERCEL_PROJECT_PRODUCTION_URL: optionalString,
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | null = null;

/**
 * Validate and return process.env. Throws a descriptive error if a required
 * variable is missing/malformed — call this from request-time code paths
 * (auth helpers, route handlers, server actions), never from module scope,
 * so `next build`'s static analysis/collection phase never triggers it.
 */
export function getEnv(): Env {
  if (cached) return cached;

  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(
      `Invalid or missing environment variables:\n${issues}\n\nCopy .env.example to .env and fill in real values.`,
    );
  }

  cached = parsed.data;
  return cached;
}

/** Where the database is. Throws when that isn't set. */
export function databaseUrl(): string {
  const { DATABASE_URL } = getEnv();
  if (!DATABASE_URL) throw new Error("DATABASE_URL isn't set, so there is no database to use.");
  return DATABASE_URL;
}

/**
 * The app's own address, for links that go into emails and out to Stripe.
 *
 * Falls back to the address Vercel provides, so a forgotten setting can't put
 * "localhost" in a patient's inbox.
 */
export function appUrl(): string {
  const env = getEnv();
  const configured = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
  if (configured.includes("//localhost") && env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  return configured;
}

/** True in production; reads NODE_ENV directly (safe at module scope, no validation needed). */
export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}
