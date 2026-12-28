import { expect, request as playwrightRequest, test, type Page } from "@playwright/test";
import { act, actionIds, fingerprint, futureTuesday, SAMPLE, SAMPLE_PASSWORD, signIn, sql } from "./helpers";

/**
 * What someone could try by calling the server themselves, without the app's
 * buttons: every rule has to hold on the server, not only on the screen.
 */
test.describe.configure({ mode: "serial" });

let reception: Page, admin: Page, dentist: Page, hygienist: Page, patient: Page;

test.beforeAll(async ({ browser }) => {
  [reception, admin, dentist, hygienist, patient] = await Promise.all(
    [SAMPLE.reception, SAMPLE.admin, SAMPLE.dentist, SAMPLE.hygienist, SAMPLE.patient].map(({ email }) =>
      signIn(browser, email),
    ),
  );
});

test("a stranger can't make any action do anything", async () => {
  const stranger = await playwrightRequest.newContext({ ignoreHTTPSErrors: true });
  const before = await fingerprint();
  const names = Object.keys(actionIds());
  expect(names.length).toBeGreaterThan(50);
  for (const name of names) {
    for (const args of [[], ["pat_ava_nguyen", "x"], [{ patientId: "pat_ava_nguyen", userId: "user_admin", role: "ADMIN" }]]) {
      const answer = await act(stranger, "/login", name, ...args);
      expect(answer.ok ?? false, name).toBe(false);
    }
  }
  expect(await fingerprint()).toBe(before);
});

test("staff can't promote themselves or take over an admin", async () => {
  await sql(
    `update users set "permissionOverrides" = '{"staff.manage": true, "permissions.manage": true}' where id = 'user_priya_nair'`,
  );
  const before = await fingerprint();
  const attempts: [string, unknown][] = [
    ["setStaffRole", { userId: "user_priya_nair", role: "ADMIN" }],
    ["setStaffRole", { userId: "user_priya_nair", role: "DENTIST" }],
    ["setStaffRole", { userId: "user_dana_reyes", role: "ADMIN" }],
    ["setStaffRole", { userId: "user_admin", role: "RECEPTIONIST" }],
    ["sendStaffPasswordLink", "user_admin"],
    ["updateStaffMember", { userId: "user_admin", name: "x", email: "taken@purity.test", phone: "" }],
    ["setStaffActive", { userId: "user_admin", isActive: false }],
    ["createStaffMember", { name: "New Admin", email: "new.admin@purity.test", phone: "", role: "ADMIN" }],
    ["setStaffPermission", { userId: "user_priya_nair", permission: "audit.view", value: true }],
    ["setStaffPermission", { userId: "user_priya_nair", permission: "prescriptions.manage", value: true }],
    ["setStaffPermission", { userId: "user_dana_reyes", permission: "audit.view", value: true }],
    ["setStaffPermission", { userId: "user_admin", permission: "staff.manage", value: false }],
  ];
  for (const [name, args] of attempts) {
    const answer = await act(reception.request, "/receptionist/dashboard", name, args);
    expect(answer.ok, `${name} ${JSON.stringify(args)}`).toBe(false);
  }
  expect(await fingerprint()).toBe(before);
  await sql(`update users set "permissionOverrides" = null where id = 'user_priya_nair'`);
});

test("a patient can't reach staff actions or another patient", async () => {
  const before = await fingerprint();
  const [{ id: othersVisit }] = await sql<{ id: string }>(
    `select id from appointments where "patientId" = 'pat_emma_williams' and status = 'CONFIRMED' limit 1`,
  );
  const call = (name: string, ...args: unknown[]) => act(patient.request, "/patient/dashboard", name, ...args);
  const answers = {
    "pay another patient's bill": await call("startInvoicePayment", "inv_1002"),
    "cancel another patient's visit": await call("cancelPatientAppointment", othersVisit),
    "move another patient's visit": await call("reschedulePatientAppointment", { appointmentId: othersVisit, startTime: `${futureTuesday(30)}T15:00:00.000Z` }),
    "message without being allowed": await call("sendPatientMessage", "pat_sarah_johnson", "Hello"),
    "message as another patient": await call("sendPatientMessage", "pat_emma_williams", "Hello"),
    "mark a bill paid": await call("markInvoicePaid", "inv_1002", "CASH"),
    "search patients": await call("searchPatients", "a"),
    "prescribe": await call("addPrescription", { patientId: "pat_sarah_johnson", medication: "Codeine", dosage: "1" }),
    "change their insurance": await call("updatePatientBilling", "pat_sarah_johnson", { insuranceProvider: "x", insurancePlan: "y" }),
    "allow themselves messages": await call("setMessagingAccess", { patientId: "pat_sarah_johnson", allowed: true }),
    "book at 3 in the morning": await call("bookPatientAppointment", { providerId: "user_dr_avery", procedureType: "Consultation", startTime: `${futureTuesday(30)}T08:00:00.000Z` }),
    "book in the past": await call("bookPatientAppointment", { providerId: "user_dr_avery", procedureType: "Consultation", startTime: "2026-01-06T15:00:00.000Z" }),
    "book a made-up treatment": await call("bookPatientAppointment", { providerId: "user_dr_avery", procedureType: "Free Implant", startTime: `${futureTuesday(30)}T15:00:00.000Z` }),
    "book with the receptionist": await call("bookPatientAppointment", { providerId: "user_priya_nair", procedureType: "Consultation", startTime: `${futureTuesday(30)}T15:00:00.000Z` }),
  };
  for (const [what, answer] of Object.entries(answers)) expect(answer.ok ?? false, what).toBe(false);
  expect(await fingerprint()).toBe(before);
});

test("only prescribers prescribe, and the allergy check can't be skipped", async () => {
  const rx = (page: Page, home: string, more: object) =>
    act(page.request, home, "addPrescription", { patientId: "pat_ava_nguyen", dosage: "500mg", ...more });
  const count = async () => (await sql(`select 1 from prescriptions`)).length;
  const before = await count();
  expect((await rx(reception, "/receptionist/dashboard", { medication: "Ibuprofen" })).ok).toBe(false);
  expect((await rx(hygienist, "/hygienist/dashboard", { medication: "Ibuprofen" })).ok).toBe(false);
  for (const medication of ["Penicillin VK", "Amoxicillin", "AMOXICILLIN 500", "Augmentin"]) {
    expect((await rx(dentist, "/dashboard", { medication })).ok, medication).toBe(false);
  }
  expect((await rx(dentist, "/dashboard", { medication: "Amoxicillin", confirmedAllergies: ["Something else"] })).ok).toBe(false);
  expect(await count()).toBe(before);
});

test("care that was started, done or turned down can't be erased", async () => {
  const remove = (id: string) => act(dentist.request, "/dashboard", "removeTreatmentPlanItem", "pat_sarah_johnson", id);
  const steps = await sql<{ id: string; status: string }>(
    `select id, status from treatment_plan_items where "patientId" = 'pat_sarah_johnson' and status <> 'PLANNED'`,
  );
  expect(steps.map((s) => s.status)).toEqual(expect.arrayContaining(["ACTIVE", "COMPLETED"]));
  for (const { id, status } of steps) {
    expect((await remove(id)).error, status).toContain("part of the record");
  }
});

test("bills refuse impossible amounts", async () => {
  const before = (await sql(`select 1 from invoices`)).length;
  const line = { description: "Exam", procedureCode: "", tooth: "", quantity: 1, unitPriceCents: 5000 };
  const bill = (change: object, more: object = {}) =>
    act(dentist.request, "/billing", "createManualInvoiceAction", {
      patientId: "pat_emma_williams",
      items: [{ ...line, ...change }],
      lineItems: [{ ...line, ...change }],
      lines: [{ ...line, ...change }],
      insuranceCents: 0,
      notes: "",
      submissionId: "c".repeat(32),
      ...more,
    });
  for (const change of [{ quantity: 0 }, { quantity: -1 }, { quantity: 1.5 }, { unitPriceCents: -100 }, { unitPriceCents: 1e12 }, { description: "" }]) {
    expect((await bill(change)).ok, JSON.stringify(change)).toBe(false);
  }
  expect((await bill({}, { insuranceCents: 5001 })).ok).toBe(false);
  expect((await bill({}, { insuranceCents: -1 })).ok).toBe(false);
  expect(await sql(`select 1 from invoices`)).toHaveLength(before);
});

test("things done at the same moment happen once", async () => {
  const day = futureTuesday(60);
  const patients = ["pat_ava_nguyen", "pat_emma_williams", "pat_ethan_walker", "pat_james_carter", "pat_michael_lee", "pat_olivia_martinez"];
  const bookings = await Promise.all(
    Array.from({ length: 24 }, (_, i) =>
      act(reception.request, "/receptionist/schedule", "bookAppointment", {
        patientId: patients[i % patients.length],
        providerId: "user_dr_avery",
        procedureType: "Exam",
        startTime: `${day}T16:00:00.000Z`,
        durationMinutes: 30,
      }),
    ),
  );
  expect(bookings.filter((b) => b.ok)).toHaveLength(1);
  const overlaps = await sql(
    `select 1 from appointments a join appointments b on a.id < b.id and a."providerId" = b."providerId"
       and a.status not in ('CANCELLED', 'NO_SHOW') and b.status not in ('CANCELLED', 'NO_SHOW')
       and a."startTime" < b."endTime" and b."startTime" < a."endTime"
     where a."startTime" > now()`,
  );
  expect(overlaps).toHaveLength(0);

  const [{ id: feeItemId }] = await sql<{ id: string }>(`select id from fee_items where "isActive" limit 1`);
  const before = (await sql(`select 1 from invoices`)).length;
  const treatment = { patientId: "pat_michael_lee", services: [{ feeItemId, quantity: 1 }], insuranceCents: 0, notes: "", submissionId: "d".repeat(32) };
  const saved = await Promise.all([1, 2, 3, 4].map(() => act(dentist.request, "/dashboard", "logTreatmentAndSendToBilling", treatment)));
  expect(saved.every((s) => s.ok)).toBe(true);
  expect(await sql(`select 1 from invoices`)).toHaveLength(before + 1);
});

test("a payment message that isn't from Stripe is refused", async ({ request }) => {
  const before = await fingerprint();
  const event = { type: "checkout.session.completed", data: { object: { payment_status: "paid", metadata: { invoiceId: "inv_1002", organizationId: "org_purity_dental" }, payment_intent: "pi_fake", amount_total: 80750, currency: "usd" } } };
  for (const signature of ["", "t=1,v1=abc", `t=${Math.floor(Date.now() / 1000)},v1=${"0".repeat(64)}`]) {
    const response = await request.post("/api/stripe/webhook", { headers: { "stripe-signature": signature }, data: event });
    expect(response.status()).toBe(400);
  }
  expect(await fingerprint()).toBe(before);
});

test("another practice can't see or touch this one", async ({ browser }) => {
  await sql(`insert into organizations (id, name, timezone, "updatedAt") values ('org_other', 'Other Dental', 'America/Chicago', now())`);
  await sql(
    `insert into users (id, "organizationId", role, email, name, "passwordHash", "passwordSetAt", "updatedAt")
     select 'user_other', 'org_other', 'ADMIN', 'admin@other.test', 'Other Admin', "passwordHash", now(), now() from users where id = 'user_admin'`,
  );
  const other = await signIn(browser, "admin@other.test", SAMPLE_PASSWORD);
  const [{ id: documentId }] = await sql<{ id: string }>(
    `insert into documents (id, "organizationId", "patientId", kind, title, "fileName", "mimeType", "sizeBytes", data, "updatedAt")
     values ('doc_attack', 'org_purity_dental', 'pat_ava_nguyen', (enum_range(null::"DocumentKind"))[1], 'Private X-ray', 'xray.png', 'image/png', 4, '\\x89504e47', now()) returning id`,
  );
  const before = await fingerprint();

  for (const path of ["/patients", "/admin/staff", "/billing", "/schedule", "/messages", "/receptionist/patients", "/admin/audit"]) {
    const html = await (await other.request.get(path)).text();
    expect(html, path).not.toMatch(/Ava Nguyen|Nguyen|Emily Avery|Kapoor/);
  }
  for (const path of ["/patients/pat_ava_nguyen", "/billing/invoices/inv_1002", "/admin/staff/user_dr_avery"]) {
    expect(await (await other.request.get(path)).text(), path).not.toMatch(/Nguyen|Carter|Avery/);
  }
  expect((await other.request.get("/api/invoices/inv_1002/pdf")).status()).toBe(404);
  expect((await other.request.get(`/api/documents/${documentId}`)).status()).toBe(404);
  expect((await dentist.request.get(`/api/documents/${documentId}`)).status()).toBe(200);

  const call = (name: string, ...args: unknown[]) => act(other.request, "/admin/dashboard", name, ...args);
  const answers = [
    await call("setStaffActive", { userId: "user_dr_avery", isActive: false }),
    await call("sendStaffPasswordLink", "user_dr_avery"),
    await call("setStaffRole", { userId: "user_dr_avery", role: "RECEPTIONIST" }),
    await call("updatePatientContact", "pat_ava_nguyen", { phone: "(212) 555-0100", email: "x@other.test" }),
    await call("setPatientStatus", { patientId: "pat_ava_nguyen", status: "INACTIVE" }),
    await call("markInvoicePaid", "inv_1002", "CASH"),
    await call("voidInvoice", "inv_1002"),
    await call("sendPatientMessage", "pat_ava_nguyen", "Hello"),
    await call("addClinicalNote", "pat_ava_nguyen", "Hello"),
    await call("deletePatientDocument", documentId),
    await call("sendPatientAccess", { patientId: "pat_ava_nguyen", email: "x@other.test" }),
  ];
  for (const [i, answer] of answers.entries()) expect(answer.ok ?? false, `attempt ${i}`).toBe(false);
  expect(await fingerprint()).toBe(before);
  expect(admin.url()).toContain("/admin");
});
