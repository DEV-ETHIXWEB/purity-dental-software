import { expect, test, type Page } from "@playwright/test";
import { expectSoundPage, linkFor, mailTo, SAMPLE, signIn } from "./helpers";

/**
 * A practice's first new patient, start to finish: a new dentist joins, the
 * front desk registers a patient, the patient books, is seen, and pays online.
 */
test.describe.configure({ mode: "serial" });

const DENTIST = { name: "Dr. Nora Quinn", email: "nora.quinn@flows.test", password: "First-Visit-2026" };
const PATIENT = { first: "Theo", last: "Marsh", email: "theo.marsh@flows.test", password: "New-Patient-2026" };

let admin: Page, dentist: Page, reception: Page, patient: Page;
let patientId: string;

test("an admin adds a dentist, who chooses their own password", async ({ browser }) => {
  admin = await signIn(browser, SAMPLE.admin.email);
  await admin.goto("/admin/staff/new");
  await admin.getByLabel("Full name").fill(DENTIST.name);
  await admin.getByRole("textbox", { name: "Email" }).fill(DENTIST.email);
  await admin.getByLabel("Role").selectOption("DENTIST");
  await admin.getByRole("button", { name: "Add staff member" }).click();
  await expect(admin.getByRole("status").getByText("was emailed to")).toBeVisible();
  // The link is the way in, so the admin must not see it when it was emailed.
  await expect(admin.getByLabel("Password link")).toHaveCount(0);

  const link = await linkFor(DENTIST.email);
  const page = await (await browser.newContext()).newPage();
  await page.goto(link);
  await expect(page.getByText("Set up your account")).toBeVisible();
  await expectSoundPage(page);
  await page.getByLabel("New password", { exact: true }).fill("short");
  await page.getByLabel("Confirm new password").fill("short");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await page.getByLabel("New password", { exact: true }).fill(DENTIST.password);
  await page.getByLabel("Confirm new password").fill(DENTIST.password);
  await page.getByRole("button", { name: "Save password" }).click();
  await page.waitForURL("**/login");

  await page.goto(link);
  await expect(page.getByLabel("Confirm new password")).toHaveCount(0);

  dentist = await signIn(browser, DENTIST.email, DENTIST.password);
  await expect(dentist).toHaveURL(/\/dashboard$/);
});

test("the front desk registers a patient and invites them", async ({ browser }) => {
  reception = await signIn(browser, SAMPLE.reception.email);
  await reception.goto("/receptionist/patients/new");
  await reception.getByLabel("First name").fill(PATIENT.first);
  await reception.getByLabel("Last name").fill(PATIENT.last);
  await reception.getByLabel("Date of birth").fill("1988-04-17");
  await reception.getByLabel("Phone").fill("(212) 555-0188");
  await reception.getByLabel(/^Email/).fill(PATIENT.email);
  await reception.getByLabel(/Allergies and alerts/).fill("Latex allergy");
  await reception.getByRole("button", { name: "Register Patient" }).click();
  // Sex is asked, never guessed.
  await expect(reception.getByRole("alert").first()).toBeVisible();
  await reception.getByLabel("Sex on file").selectOption("MALE");
  await reception.getByRole("button", { name: "Register Patient" }).click();
  await reception.waitForURL(/\/receptionist\/patients\/(?!new)/);
  patientId = reception.url().split("/").pop()!;
  await expect(reception.getByText("Latex allergy").first()).toBeVisible();

  await reception.getByRole("button", { name: "Send invitation" }).click();
  await expect(reception.getByText("was emailed to")).toBeVisible();
  await reception.getByRole("button", { name: "Done" }).click();
  await expect(reception.getByText("Invited", { exact: true })).toBeVisible();
});

test("the patient proves who they are, signs in and books a real opening", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto(await linkFor(PATIENT.email));
  await page.getByLabel("Your date of birth").fill("1988-04-18");
  await page.getByLabel("New password", { exact: true }).fill(PATIENT.password);
  await page.getByLabel("Confirm new password").fill(PATIENT.password);
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await page.getByLabel("Your date of birth").fill("1988-04-17");
  await page.getByLabel("New password", { exact: true }).fill(PATIENT.password);
  await page.getByLabel("Confirm new password").fill(PATIENT.password);
  await page.getByRole("button", { name: "Save password" }).click();
  await page.waitForURL("**/login");

  patient = await signIn(browser, PATIENT.email, PATIENT.password);
  await patient.goto("/patient/appointments");
  const provider = patient.getByLabel("Who would you like to see?");
  await provider.selectOption({ label: `${DENTIST.name} (Dentist)` });
  await patient.getByRole("group", { name: /Times on/ }).getByRole("button").first().click();
  await expectSoundPage(patient);
  await patient.getByRole("button", { name: "Continue" }).click();
  await patient.getByRole("button", { name: "Book this visit" }).click();
  await expect(patient.getByText("You're booked")).toBeVisible();
  const mails = await mailTo(PATIENT.email, 2);
  expect(mails[1].body).toContain("Purity Dental Clinic");
});

test("the dentist sees the visit, charts it and bills it", async () => {
  await dentist.goto(`/patients/${patientId}`);
  await expect(dentist.getByText("Latex allergy").first()).toBeVisible();
  await dentist.getByRole("button", { name: "Log treatment" }).click();
  const window = dentist.getByRole("dialog");
  await expect(window.getByText("Latex allergy")).toBeVisible();
  await window.getByLabel("What was done?").selectOption({ index: 1 });
  await window.getByLabel("Insurance covers").fill("20");
  await window.getByLabel(/Clinical note/).fill("Healthy gums. Used nitrile gloves.");
  await expectSoundPage(dentist);
  await window.getByRole("button", { name: "Save and send bill" }).click();
  await expect(window).toBeHidden();

  await dentist.getByRole("tab", { name: /Notes/ }).click();
  await expect(dentist.getByText("Used nitrile gloves")).toBeVisible();
});

test("the patient pays the bill online, once", async () => {
  await patient.goto("/patient/billing");
  await patient.getByRole("button", { name: "Pay this bill" }).click();
  const window = patient.getByRole("dialog");
  await window.getByRole("button", { name: /^Pay \$/ }).click();
  await patient.getByRole("heading", { name: "Stand-in for Stripe" }).waitFor();

  // Stripe is told an invoice number and an amount, and nothing about health.
  const checkouts = (await (await fetch("http://127.0.0.1:5312/checkouts")).json()) as { sent: string }[];
  const sent = decodeURIComponent(checkouts[checkouts.length - 1].sent.replace(/\+/g, " "));
  expect(sent).not.toMatch(/Theo|Marsh|flows\.test|Exam|Cleaning|Filling|gloves/);

  await patient.getByRole("button", { name: "Pay" }).click();
  await patient.waitForURL(/\/patient\/billing/);
  await expect(patient.getByText(/payment.*(received|thank)|thank.*payment/i).first()).toBeVisible();
  await patient.goto("/patient/billing");
  await expect(patient.getByRole("button", { name: "Pay this bill" })).toHaveCount(0);
  await expect(patient.getByRole("button", { name: "Pay a bill" })).toBeDisabled();

  await reception.goto(`/receptionist/patients/${patientId}`);
  await expect(reception.getByText("$0.00").first()).toBeVisible();
});

test("the patient's own pages hold none of the staff's notes", async () => {
  for (const path of ["dashboard", "appointments", "billing", "care", "messages", "settings"]) {
    const response = await patient.goto(`/patient/${path}`);
    expect(await response!.text(), path).not.toContain("nitrile gloves");
    await expectSoundPage(patient);
  }
});
