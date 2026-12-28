import { expect, test } from "@playwright/test";
import { expectSoundPage, SAMPLE, signIn } from "./helpers";

/** Every screen, for every role, on 4 sizes: it opens, fits, reads well aloud, and logs no errors. */
const PAGES = {
  admin: ["dashboard", "staff", "staff/new", "staff/user_dr_avery", "practice", "audit", "settings"].map((p) => `/admin/${p}`),
  dentist: ["/dashboard", "/schedule", "/patients", "/patients/pat_ava_nguyen", "/billing", "/billing/invoices/inv_1002", "/messages", "/settings"],
  hygienist: ["dashboard", "schedule", "patients", "patients/pat_ava_nguyen", "billing", "billing/invoices/inv_1002", "messages", "settings"].map((p) => `/hygienist/${p}`),
  reception: ["dashboard", "schedule", "patients", "patients/new", "patients/pat_ava_nguyen", "providers", "billing", "billing/invoices/inv_1002", "messages", "settings"].map((p) => `/receptionist/${p}`),
  patient: ["dashboard", "appointments", "care", "billing", "messages", "settings"].map((p) => `/patient/${p}`),
} as const;

for (const [role, paths] of Object.entries(PAGES)) {
  test(`${role} pages`, async ({ browser }) => {
    test.setTimeout(300_000);
    const page = await signIn(browser, SAMPLE[role as keyof typeof PAGES].email);
    const problems: string[] = [];
    let at = "";
    page.on("pageerror", (error) => problems.push(`${at}: ${error.message}`));
    page.on("console", (message) => {
      if (message.type() === "error") problems.push(`${at}: ${message.text()}`);
    });
    page.on("response", (response) => {
      if (response.status() >= 400) problems.push(`${at}: ${response.status()} ${response.url()}`);
    });
    for (const width of [360, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of paths) {
        at = `${path} at ${width}`;
        await page.goto(path);
        expect(new URL(page.url()).pathname, at).toBe(path);
        await expect(page.getByRole("heading", { level: 1 }).first(), at).toBeVisible();
        await test.step(at, () => expectSoundPage(page));
      }
    }
    expect(problems).toEqual([]);
  });
}
