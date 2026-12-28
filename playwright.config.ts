import { defineConfig, devices } from "@playwright/test";

/**
 * Tests of what works without a database: the sign-in and password pages, who
 * gets redirected where, security headers, and layout on small screens. They
 * also prove the app stays up, and says so honestly, when its database is down.
 *
 * Tests that sign in and do real work are in `e2e/flows`, with their own
 * config: `npm run test:flows`.
 */

const PORT = Number(process.env.PLAYWRIGHT_PORT ?? 3311);
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  testIgnore: "flows/**",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  // Builds and starts a production server on a port that won't collide with
  // any dev server that may already be running (see task context: port 3000
  // may be occupied by an unrelated process). `reuseExistingServer` is false
  // so CI/local runs always talk to a server started from this exact build.
  webServer: {
    command: `npm run build && npm run start -- -p ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      // Deliberately a database that does not exist.
      DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:5432/purity_e2e_unreachable",
      NODE_ENV: "production",
    },
  },
});
