import { expect, test, type Page } from "@playwright/test";
import { expectSoundPage, mailTo, SAMPLE, signIn, sql } from "./helpers";

/** Money: bills made by hand, paid at the desk, undone, voided and chased. */
test.describe.configure({ mode: "serial" });

const EMMA = "pat_emma_williams";
let reception: Page, dentist: Page;
let invoiceId: string;

/** What a patient owes must always be the sum of their unpaid bills. */
async function expectBalancesToAddUp() {
  const wrong = await sql(
    `select p.id from patients p
     left join invoices i on i."patientId" = p.id and i.status in ('PENDING', 'OVERDUE')
     group by p.id having p."balanceCents" <> coalesce(sum(i."totalCents"), 0)`,
  );
  expect(wrong).toEqual([]);
}

test.beforeAll(async ({ browser }) => {
  reception = await signIn(browser, SAMPLE.reception.email);
  dentist = await signIn(browser, SAMPLE.dentist.email);
});

test("a bill is made from the price list, and adds up", async () => {
  await dentist.goto("/billing/invoices");
  await dentist.getByRole("button", { name: "New invoice" }).click();
  const window = dentist.getByRole("dialog");
  await window.getByPlaceholder("Type a name, phone or email").fill("Emma");
  await window.getByRole("option", { name: /Emma Williams/ }).or(window.getByRole("button", { name: /^Emma Williams/ })).first().click();
  await window.getByLabel("Add from the price list").selectOption({ label: "Routine Cleaning ($95.00)" });
  await window.getByLabel("Insurance covers").fill("500");
  await window.getByRole("button", { name: "Create invoice" }).click();
  await expect(window.getByRole("alert")).toBeVisible();
  await window.getByLabel("Insurance covers").fill("45.50");
  await expect(window.getByText("$49.50").first()).toBeVisible();
  await expectSoundPage(dentist);
  await window.getByRole("button", { name: "Create invoice" }).click();
  await expect(window).toBeHidden();
  [{ id: invoiceId }] = await sql<{ id: string }>(`select id from invoices order by "createdAt" desc limit 1`);
  await expect(dentist.getByText("$49.50").first()).toBeVisible();
  await expectBalancesToAddUp();
  await reception.goto(`/receptionist/billing/invoices/${invoiceId}`);
});

test("it is paid at the desk, undone, and voided", async () => {
  await reception.getByRole("button", { name: "Mark as paid" }).click();
  await reception.getByRole("dialog").getByRole("button", { name: "Mark as paid" }).click();
  await expect(reception.getByRole("dialog").getByRole("alert")).toBeVisible();
  await reception.getByRole("dialog").getByLabel("Cash").check();
  await reception.getByRole("dialog").getByRole("button", { name: "Mark as paid" }).click();
  await expect(reception.getByText("Paid", { exact: true }).first()).toBeVisible();
  await expectBalancesToAddUp();

  const pdf = await reception.request.get(`/api/invoices/${invoiceId}/pdf`);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");

  // Whoever takes payments can take back a mistake.
  await reception.getByRole("button", { name: "Undo payment" }).click();
  await reception.getByRole("dialog").getByRole("button", { name: /Undo/ }).click();
  await expect(reception.getByRole("button", { name: "Mark as paid" })).toBeVisible();
  await expectBalancesToAddUp();

  // Voiding is for people who manage billing, not the front desk.
  await expect(reception.getByRole("button", { name: "Void" })).toHaveCount(0);
  await dentist.goto(`/billing/invoices/${invoiceId}`);
  await dentist.getByRole("button", { name: "Void" }).click();
  await dentist.getByRole("dialog").getByRole("button", { name: /Void/ }).click();
  await expect(dentist.getByText("Void", { exact: true }).or(dentist.getByText("Voided")).first()).toBeVisible();
  await expectBalancesToAddUp();
  const [row] = await sql(`select status from invoices where id = $1`, [invoiceId]);
  expect(row.status).toMatch(/^VOID/);
});

test("a reminder goes out by email, without saying what the bill is for", async () => {
  const [{ id }] = await sql(`select id from invoices where "patientId" = $1 and status = 'OVERDUE' limit 1`, [EMMA]);
  const before = (await mailTo("emma.williams@example.com", 0)).length;
  await reception.goto(`/receptionist/billing/invoices/${id}`);
  await reception.getByRole("button", { name: "Send reminder" }).click();
  const mails = await mailTo("emma.williams@example.com", before + 1);
  expect(mails[mails.length - 1].body).not.toMatch(/Whitening|\$297|D9972/);
});

test("the dashboard's totals match the bills", async () => {
  const [{ owed }] = await sql(
    `select coalesce(sum("totalCents"), 0)::int as owed from invoices where status in ('PENDING', 'OVERDUE')`,
  );
  const text = (owed / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
  await dentist.goto("/billing");
  await expect(dentist.getByText(text).first()).toBeVisible();
  await reception.goto("/receptionist/billing");
  await expect(reception.getByText(text).first()).toBeVisible();
});
