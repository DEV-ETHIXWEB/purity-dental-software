import { expect, test, type Page } from "@playwright/test";
import { expectSoundPage, futureTuesday, mailTo, SAMPLE, signIn, sql } from "./helpers";

/** The front desk's and the clinicians' day: the schedule, and keeping records safe. */
test.describe.configure({ mode: "serial" });

const AVA = "pat_ava_nguyen";
const DAY = futureTuesday(21);

let reception: Page, dentist: Page, hygienist: Page;

test.beforeAll(async ({ browser }) => {
  reception = await signIn(browser, SAMPLE.reception.email);
  dentist = await signIn(browser, SAMPLE.dentist.email);
  hygienist = await signIn(browser, SAMPLE.hygienist.email);
});

async function book(page: Page, patient: string, time: string) {
  await page.goto(`/receptionist/schedule?day=${DAY}`);
  await page.getByRole("button", { name: "New appointment" }).click();
  const window = page.getByRole("dialog");
  await window.getByPlaceholder("Type a name, phone or email").fill(patient);
  await window.getByRole("option", { name: new RegExp(patient) }).or(window.getByRole("button", { name: new RegExp(`^${patient}`) })).first().click();
  await window.getByLabel("Provider").selectOption({ label: "Dr. Emily Avery" });
  await window.getByLabel("Date").fill(DAY);
  await window.getByLabel("Start time").fill(time);
  await window.getByRole("button", { name: "Book appointment" }).click();
  return window;
}

test("a visit can be booked, but not on top of another", async () => {
  await expect(await book(reception, "Ava Nguyen", "10:00")).toBeHidden();
  await expect(reception.getByRole("link", { name: "Ava Nguyen" })).toBeVisible();

  const window = await book(reception, "Emma Williams", "10:15");
  await expect(window.getByRole("alert")).toBeVisible();
  await window.getByLabel("Start time").fill("11:00");
  await window.getByRole("button", { name: "Book appointment" }).click();
  await expect(window).toBeHidden();
});

test("a visit moves, and the patient is told", async () => {
  await reception.goto(`/receptionist/schedule?day=${DAY}`);
  await reception.getByRole("button", { name: "More actions for Ava Nguyen" }).click();
  await reception.getByRole("button", { name: /Move/ }).or(reception.getByRole("menuitem", { name: /Move/ })).first().click();
  const window = reception.getByRole("dialog");
  await window.getByLabel("Time").fill("11:15");
  await window.getByRole("button", { name: "Move visit" }).click();
  await expect(window.getByRole("alert")).toBeVisible();
  await window.getByLabel("Time").fill("14:00");
  await window.getByRole("button", { name: "Move visit" }).click();
  await expect(window).toBeHidden();
  await expect(reception.getByText("2:00 PM to")).toBeVisible();
  const mails = await mailTo("ava.nguyen@example.com");
  expect(mails[mails.length - 1].body).toContain("2:00 PM");
});

test("today's visit goes from checked in to finished", async () => {
  await dentist.goto("/schedule");
  for (const step of ["Check in", "Start visit", "Complete"]) {
    await dentist.getByRole("button", { name: `${step}: James Carter` }).click();
    await expect(dentist.getByRole("button", { name: `${step}: James Carter` })).toHaveCount(0);
  }
  const [visit] = await sql(
    `select status, "startedAt" is not null as started, "completedAt" is not null as completed
     from appointments where "patientId" = 'pat_james_carter' and status = 'COMPLETED' order by "startTime" desc limit 1`,
  );
  expect(visit).toEqual({ status: "COMPLETED", started: true, completed: true });
});

test("a drug that clashes with an allergy is stopped until someone confirms it", async () => {
  await dentist.goto(`/patients/${AVA}`);
  await dentist.getByRole("tab", { name: "Docs & Rx" }).click();
  await dentist.getByRole("button", { name: "Add prescription" }).click();
  await dentist.getByLabel("Medication or product").fill("Amoxicillin");
  await dentist.getByLabel("Dosage").fill("500mg");
  await dentist.getByRole("button", { name: "Save prescription" }).click();
  await expect(dentist.getByRole("button", { name: "Prescribe anyway" })).toBeVisible();
  expect(await sql(`select 1 from prescriptions where "patientId" = $1`, [AVA])).toHaveLength(0);
  await dentist.getByRole("button", { name: "Go back" }).click();
  await dentist.getByLabel("Medication or product").fill("Ibuprofen");
  await dentist.getByRole("button", { name: "Save prescription" }).click();
  await expect(dentist.getByText("Ibuprofen").first()).toBeVisible();
});

test("a hygienist charts a reading the dentist can see, and can't prescribe", async () => {
  await hygienist.goto(`/hygienist/patients/${AVA}`);
  await hygienist.getByRole("tab", { name: "Perio Chart" }).click();
  await hygienist.getByRole("button", { name: "Add reading" }).click();
  await hygienist.getByLabel("Average pocket depth (mm)").fill("2.4");
  await hygienist.getByLabel("Bleeding on probing (%)").fill("12");
  await hygienist.getByRole("button", { name: "Save reading" }).click();
  await expect(hygienist.getByText("2.4 mm").first()).toBeVisible();
  await hygienist.getByRole("tab", { name: "Docs & Rx" }).click();
  await expect(hygienist.getByRole("button", { name: "Add prescription" })).toHaveCount(0);

  await dentist.goto(`/patients/${AVA}`);
  await expect(dentist.getByText("2.4 mm").first()).toBeVisible();
});

test("the dentist adds a step to the treatment plan", async () => {
  await dentist.getByRole("tab", { name: "Treatment Plan" }).click();
  await dentist.getByRole("button", { name: /^Add/ }).first().click();
  const window = dentist.getByRole("dialog");
  await window.getByLabel("Procedure").fill("Composite Filling");
  await window.getByLabel("Tooth or area").selectOption("#14");
  await expectSoundPage(dentist);
  await window.getByRole("button", { name: "Save" }).click();
  await expect(window).toBeHidden();
  await expect(dentist.getByText("Composite Filling").first()).toBeVisible();

  // A mistake can be taken out while it is only planned.
  const change = dentist.getByRole("button", { name: /^Change Composite Filling/ });
  await change.click();
  await expect(window.getByRole("button", { name: "Remove" })).toBeVisible();
  await window.getByLabel("Status").selectOption({ label: "Completed" });
  await window.getByRole("button", { name: "Save" }).click();
  await expect(window).toBeHidden();
  await expect(dentist.getByText("Completed").first()).toBeVisible();
  await change.click();
  await expect(window.getByRole("button", { name: "Save" })).toBeVisible();
  await expect(window.getByRole("button", { name: "Remove" })).toHaveCount(0);
  await window.getByRole("button", { name: "Cancel" }).click();
});

test("a 3.5 MB X-ray uploads, and a 6 MB one is explained", async () => {
  await dentist.getByRole("tab", { name: "Docs & Rx" }).click();
  const photo = (megabytes: number) => {
    const buffer = Buffer.alloc(Math.round(megabytes * 1024 * 1024), 1);
    buffer.set([0xff, 0xd8, 0xff, 0xe0]);
    return { name: "xray.jpg", mimeType: "image/jpeg", buffer };
  };
  await dentist.getByLabel("Title").fill("Bitewing left");
  await dentist.locator("input[type=file]").setInputFiles(photo(6));
  await dentist.getByRole("button", { name: "Upload" }).click();
  await expect(dentist.getByRole("alert").filter({ hasText: "MB" })).toBeVisible();
  await dentist.locator("input[type=file]").setInputFiles(photo(3.5));
  await dentist.getByRole("button", { name: "Upload" }).click();
  await expect(dentist.getByRole("link", { name: "Bitewing left" })).toBeVisible();
});

test("a lost connection is explained, and nothing typed is lost", async () => {
  await dentist.goto(`/patients/${AVA}`);
  await dentist.getByRole("button", { name: "Edit contact details" }).click();
  const phone = dentist.getByRole("textbox", { name: "Phone" });
  await phone.fill("(212) 555-0177");
  await dentist.context().setOffline(true);
  await dentist.getByRole("button", { name: "Save" }).first().click();
  await expect(dentist.getByRole("alert").filter({ hasText: "connection" })).toBeVisible();
  await expect(phone).toHaveValue("(212) 555-0177");
  await dentist.context().setOffline(false);
  await dentist.getByRole("button", { name: "Save" }).first().click();
  await expect(dentist.getByText("(212) 555-0177")).toBeVisible();
});
