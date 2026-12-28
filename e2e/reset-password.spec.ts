import { test, expect } from "@playwright/test";

/**
 * `/reset-password` without a database, so no link can be valid. Choosing a
 * password through a real link is covered in `e2e/flows`.
 */
test.describe("/reset-password page", () => {
  for (const path of ["/reset-password", "/reset-password?token=some-token"]) {
    test(`${path} says the link no longer works instead of showing a form`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
      await expect(page.getByRole("textbox")).toHaveCount(0);
    });
  }

  test("offers a new link and the way back to sign in", async ({ page }) => {
    await page.goto("/reset-password?token=some-token");
    await page.getByRole("link", { name: "Ask for a new link" }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await page.goBack();
    await page.getByRole("link", { name: "Back to sign in" }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
});
