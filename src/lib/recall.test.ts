import { describe, expect, it } from "vitest";
import { recallDueDate, recallStatusFor } from "./recall";

const now = new Date("2026-12-28T15:00:00Z");
const patient = (over: object = {}) => ({
  status: "ACTIVE" as const,
  recallMonths: 6,
  lastVisitAt: new Date("2026-06-20T15:00:00Z"),
  nextVisitAt: null,
  ...over,
});

describe("recallDueDate", () => {
  it("adds calendar months", () => {
    expect(recallDueDate(new Date("2026-06-20T15:00:00Z"), 6).toISOString()).toBe("2026-12-20T15:00:00.000Z");
  });
  it("stops at the end of a short month", () => {
    expect(recallDueDate(new Date("2026-08-31T15:00:00Z"), 6).toISOString()).toBe("2027-02-28T15:00:00.000Z");
  });
});

describe("recallStatusFor", () => {
  it.each([
    ["overdue", {}, "Overdue by 8 days"],
    ["long overdue", { lastVisitAt: new Date("2025-12-20T15:00:00Z") }, "Overdue by 6 months"],
    ["due soon", { lastVisitAt: new Date("2026-07-05T15:00:00Z") }, "Due in 8 days"],
    ["not due yet", { lastVisitAt: new Date("2026-11-05T15:00:00Z") }, "On track"],
    ["overdue but booked", { nextVisitAt: new Date("2027-01-10T15:00:00Z") }, "On track"],
    ["a longer interval", { recallMonths: 12 }, "On track"],
    ["never seen", { lastVisitAt: null }, null],
    ["archived", { status: "INACTIVE" as const }, null],
  ])("%s", (_name, over, expected) => expect(recallStatusFor(patient(over), now)).toBe(expected));
});
