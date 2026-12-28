import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `env.ts` caches its parsed result in a module-level `cached` variable and
 * reads `process.env` only inside `getEnv()`. Each test snapshots/restores
 * `process.env` and re-imports the module fresh so one test's env mutation
 * (or cached result) can't leak into another.
 */
const ORIGINAL_ENV = { ...process.env };

async function freshEnv() {
  vi.resetModules();
  return import("./env");
}

/**
 * `NODE_ENV` is typed as a readonly property on `process.env` (`@types/node`
 * models it specially since Next/webpack/etc. often statically replace it).
 * Tests still need to set/delete it to exercise `getEnv()`'s NODE_ENV
 * handling, so route the write through an untyped index instead of
 * scattering `as any` at each call site.
 */
function setEnvVar(key: string, value: string | undefined) {
  const env = process.env as unknown as Record<string, string | undefined>;
  if (value === undefined) {
    delete env[key];
  } else {
    env[key] = value;
  }
}

describe("getEnv", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it.each([undefined, "", "  "])("without a database address (%j), only the database is off", async (value) => {
    setEnvVar("DATABASE_URL", value);
    setEnvVar("SMTP_URL", "smtps://mail.example.com");
    const { databaseUrl, getEnv } = await freshEnv();
    expect(getEnv().SMTP_URL).toBe("smtps://mail.example.com");
    expect(() => databaseUrl()).toThrow(/DATABASE_URL/);
  });

  it("succeeds when required vars are present", async () => {
    process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/db";
    const { getEnv } = await freshEnv();
    expect(() => getEnv()).not.toThrow();
    const env = getEnv();
    expect(env.DATABASE_URL).toBe("postgresql://user:pass@localhost:5432/db");
  });

  it("treats a blank optional setting as switched off", async () => {
    process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/db";
    process.env.SMTP_URL = "  ";
    const { getEnv } = await freshEnv();
    expect(getEnv().SMTP_URL).toBeUndefined();
  });

  it("NEXT_PUBLIC_APP_URL falls back to localhost when unset", async () => {
    process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/db";
    delete process.env.NEXT_PUBLIC_APP_URL;
    const { getEnv } = await freshEnv();
    expect(getEnv().NEXT_PUBLIC_APP_URL).toBe("http://localhost:3000");
  });

  it(
    "rejects an explicitly empty NEXT_PUBLIC_APP_URL rather than silently falling back " +
      "(regression test: the old buggy `?? \"http://localhost:3000\"` pattern would have " +
      "treated an empty string as present and let it through unchanged, since `??` only " +
      "falls back on null/undefined, not on empty string)",
    async () => {
      process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/db";
      process.env.NEXT_PUBLIC_APP_URL = "";
      const { getEnv } = await freshEnv();
      expect(() => getEnv()).toThrow(/NEXT_PUBLIC_APP_URL/);
    },
  );

  it("accepts an explicit non-empty NEXT_PUBLIC_APP_URL", async () => {
    process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/db";
    process.env.NEXT_PUBLIC_APP_URL = "https://app.purity.example.com";
    const { getEnv } = await freshEnv();
    expect(getEnv().NEXT_PUBLIC_APP_URL).toBe("https://app.purity.example.com");
  });

  it("caches the parsed result across multiple calls (module-level memoization)", async () => {
    process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/db";
    const { getEnv } = await freshEnv();
    const first = getEnv();
    process.env.DATABASE_URL = "postgresql://different/db";
    const second = getEnv();
    // Second call returns the cached (first) result, not a re-parse.
    expect(second).toBe(first);
    expect(second.DATABASE_URL).toBe("postgresql://user:pass@localhost:5432/db");
  });

  it("defaults NODE_ENV to development when unset", async () => {
    process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/db";
    setEnvVar("NODE_ENV", undefined);
    const { getEnv } = await freshEnv();
    expect(getEnv().NODE_ENV).toBe("development");
  });
});

describe("isProduction", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("returns true when NODE_ENV is production", async () => {
    setEnvVar("NODE_ENV", "production");
    const { isProduction } = await freshEnv();
    expect(isProduction()).toBe(true);
  });

  it("returns false when NODE_ENV is not production", async () => {
    setEnvVar("NODE_ENV", "development");
    const { isProduction } = await freshEnv();
    expect(isProduction()).toBe(false);
  });
});

describe("appUrl", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV, DATABASE_URL: "postgresql://user:pass@localhost:5432/db" };
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("uses the configured address, without a trailing slash", async () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://book.example.com/";
    const { appUrl } = await freshEnv();
    expect(appUrl()).toBe("https://book.example.com");
  });

  it("never puts localhost in a link on Vercel", async () => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    process.env.VERCEL_PROJECT_PRODUCTION_URL = "clinic.vercel.app";
    const { appUrl } = await freshEnv();
    expect(appUrl()).toBe("https://clinic.vercel.app");
  });
});
