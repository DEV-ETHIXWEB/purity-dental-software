import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { databaseUrl } from "@/lib/env";

// Prisma 7 requires an explicit driver adapter at runtime (the schema file no
// longer carries a connection URL). This module wires that up once and
// reuses a single PrismaClient instance across hot reloads in development.
//
// The PrismaPg adapter is constructed lazily (inside getPrisma()) rather
// than at module scope, via databaseUrl() — matching getEnv()'s own "validate at
// request time, not import time" contract (see src/lib/env.ts) so
// `next build`'s static analysis of route modules that merely import this
// file doesn't require DATABASE_URL to be set.

const globalForPrisma = globalThis as unknown as {
  prisma?: AppPrismaClient;
};

/**
 * Columns no query returns unless it asks for them by name.
 *
 * Any row passed to a Client Component is written into the page source, so a
 * plain `include: { provider: true }` used to send every clinician's password
 * hash to the browser. Leaving them out here makes the safe thing the default;
 * the login action and the file routes opt back in with an explicit `select`.
 */
function createPrismaClient() {
  const adapter = new PrismaPg({ connectionString: databaseUrl() });
  return new PrismaClient({
    adapter,
    omit: {
      user: { passwordHash: true, photoData: true },
      document: { data: true },
    },
  });
}

export type AppPrismaClient = ReturnType<typeof createPrismaClient>;

/** The client handed to a `prisma.$transaction(async (tx) => …)` callback. */
export type Tx = Parameters<Parameters<AppPrismaClient["$transaction"]>[0]>[0];

export const prisma =
  globalForPrisma.prisma ??
  new Proxy({} as AppPrismaClient, {
    // `receiver` is intentionally omitted (defaults to `client`, not this
    // Proxy) — Prisma's model delegates (e.g. `prisma.user`) are getters
    // that close over the real client internally, and forwarding the
    // Proxy as `receiver` would break that `this` binding.
    get(_target, prop) {
      const client = (globalForPrisma.prisma ??= createPrismaClient());
      return Reflect.get(client, prop);
    },
  });
