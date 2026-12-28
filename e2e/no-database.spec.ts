import { expect, test } from "@playwright/test";

/** With no database, everything still opens and says plainly what it can't do. */

test("no public address answers with a server error", async ({ request }) => {
  const paths = ["/", "/login", "/forgot-password", "/reset-password", "/reset-password?token=abc", "/no-such-page"];
  const records = ["/dashboard", "/api/documents/x", "/api/invoices/x/pdf", "/api/profile-photo/x"];
  for (const path of [...paths, ...records]) {
    expect((await request.get(path)).status(), path).toBeLessThan(500);
  }
});

test("signing in and asking for a link explain themselves", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("someone@example.com");
  await page.getByLabel("Password", { exact: true }).fill("Some-Password-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /try again/i })).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue("someone@example.com");

  await page.goto("/forgot-password");
  await expect(page.getByRole("heading", { name: "Something went wrong" })).toHaveCount(0);
  await expect(page.getByRole("heading").first()).toBeVisible();
});

test("the daily job and Stripe are turned away, not met with a crash", async ({ request }) => {
  expect((await request.get("/api/cron/daily")).status()).toBe(401);
  expect((await request.post("/api/stripe/webhook", { data: "{}" })).status()).toBe(404);
});
