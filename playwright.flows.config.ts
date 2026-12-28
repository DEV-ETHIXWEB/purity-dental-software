import { defineConfig, devices } from "@playwright/test";

/**
 * Tests of whole tasks (an invited patient signs in, books and pays, a dentist
 * charts a visit, an admin changes the price list) against a real database.
 *
 *   npm run build && npm run test:flows
 *
 * Needs Postgres running on this computer. It makes its own database, called
 * `purity_flows`, afresh every time and touches no other.
 */
const APP_PORT = "5311";
const HTTPS_PORT = "5314";
const FAKES_PORT = "5312";

const DEVICE = { chromium: "Desktop Chrome", firefox: "Desktop Firefox", webkit: "Desktop Safari" } as const;
/** `FLOWS_BROWSER=webkit npm run test:flows` runs the same tests in Safari's engine. */
const BROWSER = (process.env.FLOWS_BROWSER ?? "chromium") as keyof typeof DEVICE;

export default defineConfig({
  testDir: "./e2e/flows",
  // Every test shares one database, so they take turns.
  workers: 1,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  reporter: "list",
  use: {
    baseURL: `https://localhost:${HTTPS_PORT}`,
    // The certificate is made on the spot, so nobody vouches for it.
    ignoreHTTPSErrors: true,
    // Recording makes Safari's engine about 10 times slower, enough to time out.
    trace: BROWSER === "webkit" ? "off" : "retain-on-failure",
    contextOptions: { reducedMotion: "reduce" },
  },
  projects: [{ name: BROWSER, use: { ...devices[DEVICE[BROWSER]] } }],
  webServer: {
    command: "node e2e/flows/server.mjs",
    url: `http://localhost:${APP_PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { APP_PORT, HTTPS_PORT, FAKES_PORT, SMTP_PORT: "5313" },
  },
});
