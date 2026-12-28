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

/**
 * The 2 ways to have no database. They fail in different places: one when the
 * app connects, the other when it reads its settings.
 */
const CASES = [
  { name: "database down", port: PORT, address: "postgresql://postgres:postgres@127.0.0.1:5432/purity_e2e_unreachable" },
  { name: "database not set", port: PORT + 1, address: "" },
];

export default defineConfig({
  testDir: "./e2e",
  testIgnore: "flows/**",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: { trace: "on-first-retry" },
  projects: CASES.map(({ name, port }) => ({
    name,
    use: { ...devices["Desktop Chrome"], baseURL: `http://127.0.0.1:${port}` },
  })),
  // Started one after the other, so the first makes the build that both use.
  // Never reuses a running server: the tests must see this exact build.
  webServer: CASES.map(({ port, address }, index) => ({
    command: `${index === 0 ? "npm run build && " : ""}npm run start -- -p ${port}`,
    url: `http://127.0.0.1:${port}/login`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: { DATABASE_URL: address, DIRECT_DATABASE_URL: "", NODE_ENV: "production" },
  })),
});
