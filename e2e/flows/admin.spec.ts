import { expect, test, type Page } from "@playwright/test";
import { expectSoundPage, futureTuesday, SAMPLE, signIn, sql } from "./helpers";

/** What an admin changes has to show up everywhere it matters. */
test.describe.configure({ mode: "serial" });

let admin: Page, dentist: Page, patient: Page;

test.beforeAll(async ({ browser }) => {
  admin = await signIn(browser, SAMPLE.admin.email);
  dentist = await signIn(browser, SAMPLE.dentist.email);
  patient = await signIn(browser, SAMPLE.patient.email);
});

test("a new service is offered, and a removed one is not", async () => {
  await admin.goto("/admin/practice");
  await admin.getByRole("button", { name: "Add service" }).click();
  await admin.getByRole("textbox", { name: "Name", exact: true }).fill("Night Guard");
  await admin.getByLabel("Code (optional)").fill("D9944");
  await admin.getByLabel("Price ($)").fill("420");
  await admin.getByRole("button", { name: "Save", exact: true }).click();
  await expect(admin.getByText("$420.00")).toBeVisible();
  await admin.getByRole("button", { name: "Remove Teeth Whitening" }).click();
  await admin.getByRole("button", { name: /Show removed/ }).click();
  await expect(admin.getByRole("button", { name: "Put back Teeth Whitening" })).toBeVisible();

  await dentist.goto("/patients/pat_ava_nguyen");
  await dentist.getByRole("button", { name: "Log treatment" }).click();
  const options = dentist.getByRole("dialog").getByLabel("What was done?").locator("option");
  await expect(options.filter({ hasText: "Night Guard ($420.00)" })).toHaveCount(1);
  await expect(options.filter({ hasText: "Teeth Whitening" })).toHaveCount(0);
});

test("opening hours and closed days decide what patients are offered", async () => {
  const holiday = futureTuesday(1);
  await admin.goto("/admin/practice");
  await admin.getByLabel("Opens at").fill("10:00");
  await admin.getByLabel("Closes at").fill("12:00");
  await admin.getByRole("checkbox", { name: "Friday" }).uncheck();
  await admin.getByLabel("Holidays and other closed days").fill(holiday);
  await admin.getByRole("button", { name: "Add", exact: true }).click();
  await admin.getByLabel("Phone").fill("(212) 555-0199");
  await admin.getByRole("button", { name: "Save practice settings" }).click();
  await expect(admin.getByText(/^Saved/).first()).toBeVisible();

  await patient.goto("/patient/appointments");
  const days = patient.getByRole("group", { name: "Day" }).getByRole("button");
  await expect(days.first()).toBeVisible();
  const holidayChip = new Date(`${holiday}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  for (const label of await days.allInnerTexts()) {
    expect(label).not.toMatch(/Fri|Sat|Sun/);
    expect(label.split("\n").pop()).not.toBe(holidayChip);
  }
  for (const time of await patient.getByRole("group", { name: /Times on/ }).getByRole("button").allInnerTexts()) {
    expect(time).toMatch(/^1[01]:[0-5]\d AM$/);
  }
  await patient.goto("/patient/dashboard");
  await expect(patient.getByText("(212) 555-0199").first()).toBeVisible();
});

test("taking a permission away takes the button and the action away", async () => {
  await admin.goto("/admin/staff/user_dr_avery");
  await admin.getByRole("radiogroup", { name: /^View billing/ }).getByRole("radio").last().click();
  await expect(admin.getByText("Saved.")).toBeVisible();
  await expectSoundPage(admin);
  await dentist.goto("/billing");
  await expect(dentist).not.toHaveURL(/\/billing/);
  await expect(dentist.getByRole("link", { name: "Billing" })).toHaveCount(0);
  await admin.getByRole("radiogroup", { name: /^View billing/ }).getByRole("radio").first().click();
  await expect(admin.getByText("Using the dentist defaults for everything.")).toBeVisible();
});

test("a deactivated account is out at once", async ({ browser }) => {
  const kapoor = await signIn(browser, "raj.kapoor@purity.dev");
  await admin.goto("/admin/staff/user_dr_kapoor");
  await admin.getByRole("button", { name: "Deactivate account" }).click();
  await admin.getByRole("button", { name: "Yes, deactivate" }).click();
  await expect(admin.getByRole("button", { name: "Reactivate account" })).toBeVisible();
  await kapoor.goto("/dashboard");
  await expect(kapoor).toHaveURL(/\/login/);
  await admin.getByRole("button", { name: "Reactivate account" }).click();
  await expect(admin.getByRole("button", { name: "Deactivate account" })).toBeVisible();
});

test("the last admin can't lock everyone out", async () => {
  await admin.goto("/admin/staff/user_admin");
  await expect(admin.getByRole("button", { name: "Deactivate account" })).toBeDisabled();
  expect(await sql(`select 1 from users where role = 'ADMIN' and "isActive"`)).toHaveLength(1);
});

test("the activity log finds what happened to a patient", async () => {
  await dentist.goto("/patients/pat_olivia_martinez");
  await admin.goto("/admin/audit");
  await admin.getByRole("searchbox", { name: "Search", exact: true }).fill("Olivia");
  await admin.getByRole("button", { name: "Search", exact: true }).click();
  await expect(admin).toHaveURL(/Olivia/);
  await expect(admin.getByText("Opened a patient's record").first()).toBeVisible();
  await expect(admin.getByRole("link", { name: "Ava Nguyen" })).toHaveCount(0);
  await expectSoundPage(admin);
});
