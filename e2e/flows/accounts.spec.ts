import { expect, test } from "@playwright/test";
import { linkFor, mailTo, SAMPLE, SAMPLE_PASSWORD, signIn, sql } from "./helpers";

/** Signing in, staying signed in, and keeping everyone else out. */

const KAPOOR = "raj.kapoor@purity.dev";

// However a test ends, the accounts it locked stay usable for the ones that follow.
test.afterEach(() => sql(`delete from rate_limits`));

test("changing a password signs out every other device", async ({ browser }) => {
  const here = await signIn(browser, KAPOOR);
  const elsewhere = await signIn(browser, KAPOOR);
  await here.goto("/settings");
  await here.getByLabel("Current password").fill("not-the-password");
  await here.getByLabel("New password", { exact: true }).fill("Changed-Pass-2026");
  await here.getByLabel("Confirm new password").fill("Changed-Pass-2026");
  await here.getByRole("button", { name: "Change password" }).click();
  await expect(here.getByRole("alert").first()).toBeVisible();
  await here.getByLabel("Current password").fill(SAMPLE_PASSWORD);
  await here.getByLabel("New password", { exact: true }).fill("Changed-Pass-2026");
  await here.getByLabel("Confirm new password").fill("Changed-Pass-2026");
  await here.getByRole("button", { name: "Change password" }).click();
  await expect(here.getByRole("status").filter({ hasText: /changed/i })).toBeVisible();
  await here.goto("/dashboard");
  await expect(here).toHaveURL(/\/dashboard/);
  await elsewhere.goto("/dashboard");
  await expect(elsewhere).toHaveURL(/\/login/);
});

test("a forgotten password is replaced by email, and a stranger learns nothing", async ({ page, browser }) => {
  const answers: string[] = [];
  for (const email of ["nobody@purity.test", KAPOOR]) {
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: /send|reset/i }).click();
    const answer = page.getByRole("status").first();
    await expect(answer).toBeVisible();
    answers.push((await answer.innerText()).replaceAll(email, "…"));
  }
  expect(answers[0]).toBe(answers[1]);
  expect(await mailTo("nobody@purity.test", 0)).toHaveLength(0);

  const link = await linkFor(KAPOOR);
  await page.goto(link);
  await page.getByLabel("New password", { exact: true }).fill(SAMPLE_PASSWORD);
  await page.getByLabel("Confirm new password").fill(SAMPLE_PASSWORD);
  await page.getByRole("button", { name: "Save password" }).click();
  await page.waitForURL("**/login");
  await signIn(browser, KAPOOR);
});

test("guessing a password stops after 10 tries, even with the right one", async ({ page }) => {
  await sql(`delete from rate_limits`);
  const sessions = async () => (await sql(`select 1 from sessions where "userId" = 'user_dr_kapoor'`)).length;
  const before = await sessions();
  await page.goto("/login");
  // Counted in the database: every wrong guess shows the same words, so the page can't tell them apart.
  const counted = async () => Number((await sql<{ n: number }>(`select max(count) as n from rate_limits`))[0].n ?? 0);
  const guess = async (password: string, number: number) => {
    await page.getByLabel("Email").fill("raj.kapoor@purity.dev");
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect.poll(counted, `guess ${number}`).toBe(number);
    await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  };
  for (let i = 1; i <= 10; i++) await guess(`Wrong-guess-${i}`, i);
  await expect(page.getByText("Invalid email or password")).toBeVisible();
  await guess(SAMPLE_PASSWORD, 11);
  await expect(page.getByText("Too many attempts")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
  expect(await sessions()).toBe(before);
});

test("staff are signed out after a while away, and come back to the same page", async ({ browser }) => {
  const page = await signIn(browser, SAMPLE.hygienist.email);
  await page.goto("/hygienist/patients/pat_ava_nguyen");
  await sql(
    `update sessions set "lastSeenAt" = now() - interval '16 minutes', "expiresAt" = now() - interval '1 minute'
     where "userId" = 'user_dana_reyes'`,
  );
  await page.reload();
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel("Email").fill(SAMPLE.hygienist.email);
  await page.getByLabel("Password", { exact: true }).fill(SAMPLE_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/hygienist\/patients\/pat_ava_nguyen/);
});

test("each role stays in its own portal, and patients in their own records", async ({ browser }) => {
  const patient = await signIn(browser, SAMPLE.patient.email);
  for (const path of ["/dashboard", "/patients/pat_ava_nguyen", "/receptionist/billing", "/hygienist/patients", "/admin/staff"]) {
    await patient.goto(path);
    expect(new URL(patient.url()).pathname, path).toMatch(/^\/patient\//);
  }
  // Another patient's invoice.
  expect((await patient.request.get("/api/invoices/inv_1002/pdf")).status()).toBe(404);
  expect((await patient.request.get("/api/invoices/inv_1001/pdf")).status()).toBe(200);

  const reception = await signIn(browser, SAMPLE.reception.email);
  for (const path of ["/admin/staff", "/admin/audit", "/dashboard"]) {
    await reception.goto(path);
    expect(new URL(reception.url()).pathname, path).toMatch(/^\/receptionist\//);
  }
});

test("no page carries a password hash or a sign-in token", async ({ browser }) => {
  const pages = {
    patient: ["/patient/dashboard", "/patient/care", "/patient/messages"],
    reception: ["/receptionist/schedule", "/receptionist/providers", "/receptionist/patients/pat_ava_nguyen"],
    dentist: ["/dashboard", "/schedule", "/patients/pat_ava_nguyen", "/billing/invoices/inv_1002"],
    admin: ["/admin/staff", "/admin/staff/user_dr_avery", "/admin/audit"],
  } as const;
  for (const [role, paths] of Object.entries(pages)) {
    const page = await signIn(browser, SAMPLE[role as keyof typeof pages].email);
    for (const path of paths) {
      expect(await (await page.request.get(path)).text(), path).not.toMatch(/\$2[aby]\$1\d\$|passwordHash|tokenHash|photoData/);
    }
  }
});

test("the daily job needs its secret, and reminds each patient once", async ({ request }) => {
  expect((await request.get("/api/cron/daily")).status()).toBe(401);
  await sql(
    `update appointments set "startTime" = date_trunc('day', now()) + interval '1 day 16 hours',
       "endTime" = date_trunc('day', now()) + interval '1 day 17 hours', status = 'CONFIRMED', "reminderSentAt" = null
     where id = (select id from appointments where "patientId" = 'pat_ethan_walker' limit 1)`,
  );
  const before = (await mailTo("ethan.walker@example.com", 0)).length;
  const run = () => request.get("/api/cron/daily", { headers: { authorization: "Bearer flow-tests" } });
  expect(await (await run()).json()).toMatchObject({ overdue: "ok", cleanup: "ok" });
  await run();
  const mails = await mailTo("ethan.walker@example.com", before + 1);
  expect(mails).toHaveLength(before + 1);
  expect(mails[before].body).not.toMatch(/Filling|Diabetic/);
});
