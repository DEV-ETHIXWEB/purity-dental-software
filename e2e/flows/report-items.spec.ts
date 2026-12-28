import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { act, futureTuesday, SAMPLE, SAMPLE_PASSWORD, signIn, sql } from "./helpers";

/** Problems the first QA report found that no other test here covers. */
test.describe.configure({ mode: "serial" });

const AVA = "pat_ava_nguyen";
const DAY = futureTuesday(90);

let reception: Page, admin: Page, dentist: Page, hygienist: Page, patient: Page;

test.beforeAll(async ({ browser }) => {
  [reception, admin, dentist, hygienist, patient] = await Promise.all(
    [SAMPLE.reception, SAMPLE.admin, SAMPLE.dentist, SAMPLE.hygienist, SAMPLE.patient].map(({ email }) =>
      signIn(browser, email),
    ),
  );
});

async function addDocument(id: string): Promise<string> {
  await sql(
    `insert into documents (id, "organizationId", "patientId", kind, title, "fileName", "mimeType", "sizeBytes", data, "updatedAt")
     values ($1, 'org_purity_dental', $2, 'XRAY', 'Test X-ray', 'xray.png', 'image/png', 4, '\\x89504e47', now())`,
    [id, AVA],
  );
  return `/api/documents/${id}`;
}

test("a permission that is off is off everywhere", async () => {
  const file = await addDocument("doc_permission");
  const write = () => act(hygienist.request, "/hygienist/dashboard", "sendPatientMessage", AVA, "Hello");
  expect((await write()).ok).toBe(true);
  expect((await hygienist.request.get(file)).status()).toBe(200);

  await sql(`update users set "permissionOverrides" = '{"messaging.reply": false, "patients.view": false}' where id = 'user_dana_reyes'`);
  expect((await write()).ok).toBe(false);
  expect((await hygienist.request.get(file)).status()).toBe(403);
  await hygienist.goto(`/hygienist/patients/${AVA}`);
  await expect(hygienist.getByRole("heading", { name: "Ava Nguyen" })).toHaveCount(0);
  await sql(`update users set "permissionOverrides" = null where id = 'user_dana_reyes'`);
});

test("opening a record, opening a file and failing to sign in are all logged", async ({ page }) => {
  const count = async (action: string) =>
    (await sql(`select 1 from audit_logs where action = $1`, [action])).length;
  const before = [await count("patient.viewed"), await count("document.viewed"), await count("auth.login_failed")];
  await sql(`delete from audit_logs where action = 'patient.viewed' and "resourceId" = 'pat_james_carter'`);
  await dentist.goto("/patients/pat_james_carter");
  await dentist.request.get(await addDocument("doc_logged"));
  await page.goto("/login");
  await page.getByLabel("Email").fill(SAMPLE.hygienist.email);
  await page.getByLabel("Password", { exact: true }).fill("Not-The-Password-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Invalid email or password")).toBeVisible();
  expect(await sql(`select 1 from audit_logs where action = 'patient.viewed' and "resourceId" = 'pat_james_carter'`)).not.toHaveLength(0);
  expect(await count("document.viewed")).toBeGreaterThan(before[1]);
  expect(await count("auth.login_failed")).toBeGreaterThan(before[2]);
});

test("a made-up network address doesn't get around the sign-in limit", async ({ browser }) => {
  await sql(`delete from rate_limits`);
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  let stoppedAt = 0;
  for (let i = 1; i <= 35 && !stoppedAt; i++) {
    await page.setExtraHTTPHeaders({ "x-forwarded-for": `203.0.113.${i}` });
    await page.getByLabel("Email").fill("raj.kapoor@purity.dev");
    await page.getByLabel("Password", { exact: true }).fill(`Wrong-guess-${i}`);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect.poll(async () => (await sql<{ n: number }>(`select max(count) as n from rate_limits`))[0].n).toBe(i);
    await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
    if (await page.getByText("Too many attempts").isVisible()) stoppedAt = i;
  }
  // Each address is new, so only the limit on the account itself can stop this.
  expect(stoppedAt).toBeGreaterThan(0);
  expect(stoppedAt).toBeLessThanOrEqual(31);
  await sql(`delete from rate_limits`);
});

test("finished visits can't be cancelled or moved, by anyone", async () => {
  const mine = await act(patient.request, "/patient/dashboard", "cancelPatientAppointment", "appt_rc_9");
  expect(mine.ok).toBe(false);
  const moved = await act(reception.request, "/receptionist/schedule", "moveAppointment", {
    appointmentId: "appt_7",
    startTime: `${DAY}T18:00:00.000Z`,
  });
  expect(moved.ok).toBe(false);
  expect(await sql(`select 1 from appointments where id in ('appt_rc_9', 'appt_7') and status = 'COMPLETED'`)).toHaveLength(2);
});

test("staff can't book in the past, or one patient in two chairs", async () => {
  const book = (patientId: string, providerId: string, startTime: string) =>
    act(reception.request, "/receptionist/schedule", "bookAppointment", {
      patientId, providerId, procedureType: "Exam", startTime, durationMinutes: 30,
    });
  expect((await book(AVA, "user_dr_avery", "2026-01-06T16:00:00.000Z")).ok).toBe(false);
  expect((await book(AVA, "user_dr_avery", `${DAY}T16:00:00.000Z`)).ok).toBe(true);
  expect((await book(AVA, "user_dr_kapoor", `${DAY}T16:15:00.000Z`)).ok).toBe(false);
  expect((await book("pat_emma_williams", "user_dr_kapoor", `${DAY}T16:15:00.000Z`)).ok).toBe(true);
});

test("late bills turn overdue by themselves", async () => {
  await sql(`update invoices set status = 'PENDING', "dueAt" = now() - interval '3 days' where id = 'inv_1002'`);
  await sql(`update invoices set status = 'PENDING', "dueAt" = now() + interval '3 days' where id = 'inv_1006'`);
  await dentist.goto("/billing");
  await dentist.goto("/billing/invoices/inv_1002");
  await expect(dentist.getByText("Overdue").first()).toBeVisible();
  const [late] = await sql<{ status: string }>(`select status from invoices where id = 'inv_1002'`);
  const [onTime] = await sql<{ status: string }>(`select status from invoices where id = 'inv_1006'`);
  expect([late.status, onTime.status]).toEqual(["OVERDUE", "PENDING"]);
});

test("a patient's name, birth date, phone and email have to make sense", async () => {
  const good = { firstName: "Ava", lastName: "Nguyen", dateOfBirth: "1999-07-21", sex: "FEMALE" };
  const who = (change: object) =>
    act(reception.request, "/receptionist/dashboard", "updatePatientDemographics", AVA, { ...good, ...change });
  const reach = (phone: string, email: string) =>
    act(reception.request, "/receptionist/dashboard", "updatePatientContact", AVA, { phone, email });
  for (const change of [{ firstName: " " }, { lastName: "" }, { dateOfBirth: "2090-01-01" }, { dateOfBirth: "nope" }, { sex: "?" }]) {
    expect((await who(change)).ok, JSON.stringify(change)).toBe(false);
  }
  expect((await reach("hello", "ava.nguyen@example.com")).ok).toBe(false);
  expect((await reach("(555) 447-8813", "not-an-email")).ok).toBe(false);
  expect((await who({})).ok).toBe(true);
  expect((await reach("(555) 447-8813", "ava.nguyen@example.com")).ok).toBe(true);
});

test("a second record for the same person is questioned, and look-alikes can be told apart", async () => {
  await reception.goto("/receptionist/patients/new");
  await reception.getByLabel("First name").fill("Ava");
  await reception.getByLabel("Last name").fill("Nguyen");
  await reception.getByLabel("Date of birth").fill("1999-07-21");
  await reception.getByLabel("Phone").fill("(212) 555-0111");
  await reception.getByLabel("Sex on file").selectOption("FEMALE");
  await reception.getByRole("button", { name: "Register Patient" }).click();
  await expect(reception.getByText(/already|same person|possible/i).first()).toBeVisible();
  expect(await sql(`select 1 from patients where "lastName" = 'Nguyen'`)).toHaveLength(1);

  await reception.goto("/receptionist/schedule");
  await reception.getByRole("button", { name: "New appointment" }).click();
  const window = reception.getByRole("dialog");
  await window.getByPlaceholder("Type a name, phone or email").fill("Ava");
  await expect(window.getByText(/Jul 21, 1999/)).toBeVisible();
});

test("switching off a clinician asks first, and says who is still booked with them", async () => {
  await admin.goto("/receptionist/providers");
  await admin.getByRole("button", { name: /^Disable .*Avery/ }).click();
  const window = admin.getByRole("dialog");
  await expect(window.getByText(/\d+ upcoming visits? (is|are) still booked/)).toBeVisible();
  await window.getByRole("button", { name: /Cancel|Keep/ }).click();
  expect(await sql(`select 1 from users where id = 'user_dr_avery' and "isActive"`)).toHaveLength(1);
});

test("an easily guessed password is refused", async () => {
  await dentist.goto("/settings");
  for (const weak of ["aaaaaaaaaaaa", "alllowercase1", "Short1"]) {
    await dentist.getByLabel("Current password").fill(SAMPLE_PASSWORD);
    await dentist.getByLabel("New password", { exact: true }).fill(weak);
    await dentist.getByLabel("Confirm new password").fill(weak);
    await dentist.getByRole("button", { name: "Change password" }).click();
    await expect(dentist.getByRole("alert").first(), weak).toBeVisible();
  }
  await expect(dentist.getByRole("status").filter({ hasText: /changed/i })).toHaveCount(0);
});

test("a page that doesn't exist loads cleanly", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && !/404 \(Not Found\)/.test(message.text())) errors.push(message.text());
  });
  expect((await page.goto("/no-such-page"))?.status()).toBe(404);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("link").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("a consent form is sent, signed once by the patient, and seen by staff", async () => {
  await dentist.goto("/patients/pat_sarah_johnson");
  const sent = await act(dentist.request, "/dashboard", "issueConsentForm", {
    patientId: "pat_sarah_johnson",
    title: "Extraction consent",
    body: "I understand the risks that were explained to me.",
  });
  expect(sent.ok).toBe(true);
  const [{ id }] = await sql<{ id: string }>(`select id from consent_forms where title = 'Extraction consent'`);
  const sign = (page: Page, home: string, name: string) => act(page.request, home, "signConsentForm", id, name);
  expect((await sign(dentist, "/dashboard", "Dr. Emily Avery")).ok).toBe(false);
  expect((await sign(patient, "/patient/dashboard", " ")).ok).toBe(false);

  await patient.goto("/patient/care");
  await expect(patient.getByText("Extraction consent").first()).toBeVisible();
  expect((await sign(patient, "/patient/dashboard", "Sarah Johnson")).ok).toBe(true);
  expect((await sign(patient, "/patient/dashboard", "Someone Else")).ok).toBe(false);
  await dentist.goto("/patients/pat_sarah_johnson");
  await dentist.getByRole("tab", { name: "Docs & Rx" }).click();
  await expect(dentist.getByText(/Signed/).first()).toBeVisible();
});

test("a patient waiting for an opening is booked and leaves the list", async () => {
  const start = `${DAY}T19:00:00.000Z`;
  const booked = await act(reception.request, "/receptionist/schedule", "bookFromWaitlist", {
    waitlistEntryId: "wait_1", providerId: "user_dana_reyes", startTime: start,
  });
  expect(booked.ok, booked.error).toBe(true);
  expect(await sql(`select 1 from waitlist_entries where id = 'wait_1'`)).toHaveLength(0);
  expect(await sql(`select 1 from appointments where "patientId" = $1 and "startTime" = $2::timestamp`, [AVA, start.slice(0, 19)])).toHaveLength(1);
});

test("the invoice PDF says the same as the screen", async () => {
  const [bill] = await sql<{ total: number; insurance: number; name: string }>(
    `select i."totalCents" as total, i."insuranceAdjustmentCents" as insurance, p."lastName" as name
     from invoices i join patients p on p.id = i."patientId" where i.id = 'inv_1002'`,
  );
  const response = await dentist.request.get("/api/invoices/inv_1002/pdf");
  expect(response.headers()["content-type"]).toContain("application/pdf");
  const text = execFileSync("pdftotext", ["-layout", "-", "-"], { input: await response.body() }).toString();
  expect(text).toContain("INV-1002");
  expect(text).toContain(bill.name);
  expect(text).toContain(`$${(bill.total / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`);
  expect(text).toContain("Purity Dental Clinic");
  await dentist.goto("/billing/invoices/inv_1002");
  await expect(dentist.getByText(`$${(bill.total / 100).toFixed(2)}`).first()).toBeVisible();
});

test("a damaged or mislabelled X-ray is refused, not saved", async () => {
  const before = (await sql(`select 1 from documents`)).length;
  await dentist.goto(`/patients/${AVA}`);
  await dentist.getByRole("tab", { name: "Docs & Rx" }).click();
  await dentist.getByLabel("Title").fill("Broken scan");
  await dentist
    .locator("input[type=file]")
    .setInputFiles({ name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from("not a pdf at all") });
  await dentist.getByRole("button", { name: "Upload" }).click();
  await expect(dentist.getByRole("alert").filter({ hasText: "damaged" })).toBeVisible();
  expect(await sql(`select 1 from documents`)).toHaveLength(before);
});

test("a profile photo uploads, shows, and only real pictures are taken", async () => {
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  );
  await reception.goto("/receptionist/settings");
  const input = reception.locator('input[type="file"]').first();
  await input.setInputFiles({ name: "me.png", mimeType: "image/png", buffer: Buffer.from("<script>alert(1)</script>") });
  await expect(reception.getByText(/can't be read as a photo/)).toBeVisible();
  expect(await sql(`select 1 from users where id = 'user_priya_nair' and "photoData" is not null`)).toHaveLength(0);
  await input.setInputFiles({ name: "me.png", mimeType: "image/png", buffer: png });
  await expect.poll(async () => (await sql(`select 1 from users where id = 'user_priya_nair' and "photoData" is not null`)).length).toBe(1);
  const photo = await reception.request.get("/api/profile-photo/user_priya_nair");
  expect(photo.status()).toBe(200);
  // Photos are shrunk in the browser first, and saved as JPEG.
  expect(photo.headers()["content-type"]).toBe("image/jpeg");
});
