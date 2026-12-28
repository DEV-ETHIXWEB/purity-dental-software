import { createHash } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { SAMPLE, SAMPLE_PASSWORD, sql } from "./helpers";

/** People who type and tap before the page has finished loading. */
test.describe.configure({ mode: "serial" });

const NEW_PASSWORD = "Early-Tap-2026";

/** Opens a page whose scripts take a while, and notes every address it goes through. */
async function openSlowly(page: Page, path: string): Promise<string[]> {
  const addresses: string[] = [];
  page.on("framenavigated", (frame) => addresses.push(frame.url()));
  page.on("request", (request) => addresses.push(request.url()));
  await page.route("**/_next/static/**/*.js", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue().catch(() => {});
  });
  await page.goto(path, { waitUntil: "commit" });
  return addresses;
}

test("signing in before the page is ready still signs in, and opens the page they wanted", async ({ page }) => {
  const addresses = await openSlowly(page, "/login?from=%2Fbilling");
  await page.getByLabel("Email").fill(SAMPLE.dentist.email);
  await page.getByLabel("Password", { exact: true }).fill(SAMPLE_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click({ noWaitAfter: true });
  await expect(page).toHaveURL(/\/billing$/, { timeout: 20_000 });
  expect(addresses.join("\n")).not.toContain(encodeURIComponent(SAMPLE_PASSWORD));
});

test("details filled in before the page is ready aren't called missing", async ({ page }) => {
  await openSlowly(page, "/login");
  await page.getByLabel("Email").fill(SAMPLE.dentist.email);
  await page.getByLabel("Password", { exact: true }).fill(SAMPLE_PASSWORD);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Email is required")).toHaveCount(0);
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
});

test("a new password saved before the page is ready is saved, and never shows in an address", async ({ page }) => {
  const token = "slow-phone-token";
  await sql(
    `insert into password_reset_tokens (id, "userId", purpose, "tokenHash", "expiresAt")
     select 'slow_phone', "userId", 'INVITE', $1, now() + interval '1 day' from patients where id = 'pat_sarah_johnson'`,
    [createHash("sha256").update(token).digest("hex")],
  );
  const [{ born }] = await sql<{ born: string }>(
    `select to_char("dateOfBirth", 'YYYY-MM-DD') as born from patients where id = 'pat_sarah_johnson'`,
  );

  const addresses = await openSlowly(page, `/reset-password?token=${token}`);
  await page.getByLabel("Your date of birth").fill(born);
  await page.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel("Confirm new password").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Save password" }).click({ noWaitAfter: true });
  await expect(page).toHaveURL(/\/login$/, { timeout: 20_000 });
  expect(addresses.join("\n")).not.toContain(NEW_PASSWORD);
  expect(addresses.join("\n")).not.toContain(born);

  await page.getByLabel("Email").fill(SAMPLE.patient.email);
  await page.getByLabel("Password", { exact: true }).fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/patient\/dashboard$/, { timeout: 20_000 });
});
