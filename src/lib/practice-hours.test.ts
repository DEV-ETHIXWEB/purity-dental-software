import { describe, expect, it } from "vitest";
import {
  addDays,
  formatMinutes,
  instantOnDay,
  isDayKey,
  isOpenDay,
  isWithinHours,
  openingsForDay,
  type PracticeHours,
} from "./practice-hours";

const hours: PracticeHours = {
  timezone: "America/New_York",
  openMinutes: 8 * 60,
  closeMinutes: 17 * 60,
  workDays: [1, 2, 3, 4, 5],
  closedDates: ["2027-01-01"],
};
const longAgo = new Date("2026-01-01T00:00:00Z");
const at = (day: string, minutes: number) => instantOnDay(day, minutes, hours.timezone);

describe("day keys", () => {
  it("refuses days that don't exist", () => {
    expect(isDayKey("2027-02-28")).toBe(true);
    expect(isDayKey("2027-02-30")).toBe(false);
    expect(isDayKey("28/02/2027")).toBe(false);
  });
  it("steps over month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });
});

describe("isOpenDay", () => {
  it("follows the week and the closed dates", () => {
    expect(isOpenDay("2027-01-04", hours)).toBe(true); // Monday
    expect(isOpenDay("2027-01-03", hours)).toBe(false); // Sunday
    expect(isOpenDay("2027-01-01", hours)).toBe(false); // a closed Friday
  });
});

describe("openingsForDay", () => {
  const day = "2027-01-04";
  const list = (over: Partial<Parameters<typeof openingsForDay>[0]> = {}) =>
    openingsForDay({ dayKey: day, hours, busy: [], durationMinutes: 45, now: longAgo, ...over });

  it("runs from opening to the last start that still finishes by closing", () => {
    const openings = list();
    expect(openings[0]).toEqual(at(day, 8 * 60));
    expect(openings.at(-1)).toEqual(at(day, 16 * 60));
    expect(openings).toHaveLength(17);
  });
  it("offers nothing on a closed day", () => {
    expect(list({ dayKey: "2027-01-01" })).toEqual([]);
    expect(list({ dayKey: "2027-01-03" })).toEqual([]);
  });
  it("leaves out anything overlapping an existing visit, but not one that ends as it starts", () => {
    const busy = [{ startTime: at(day, 10 * 60), endTime: at(day, 11 * 60) }];
    const minutes = list({ busy }).map((d) => (d.getTime() - at(day, 0).getTime()) / 60_000);
    expect(minutes).not.toContain(9 * 60 + 30);
    expect(minutes).not.toContain(10 * 60);
    expect(minutes).not.toContain(10 * 60 + 30);
    expect(minutes).toContain(9 * 60);
    expect(minutes).toContain(11 * 60);
  });
  it("needs two hours' notice", () => {
    expect(list({ now: at(day, 10 * 60 + 10) })[0]).toEqual(at(day, 12 * 60 + 30));
  });
  it("keeps the wall-clock time on the day the clocks change", () => {
    const sundays = { ...hours, workDays: [0] };
    const [first] = list({ dayKey: "2027-03-14", hours: sundays });
    expect(first.toISOString()).toBe("2027-03-14T12:00:00.000Z"); // 8:00 AM, already in daylight time
  });
});

describe("isWithinHours", () => {
  const visit = (day: string, from: number, to: number) => ({ startTime: at(day, from), endTime: at(day, to) });
  it("accepts a visit ending at closing time and refuses one running past it", () => {
    expect(isWithinHours(visit("2027-01-04", 16 * 60, 17 * 60), hours)).toBe(true);
    expect(isWithinHours(visit("2027-01-04", 16 * 60 + 30, 17 * 60 + 15), hours)).toBe(false);
  });
  it("refuses before opening and closed days", () => {
    expect(isWithinHours(visit("2027-01-04", 7 * 60, 8 * 60), hours)).toBe(false);
    expect(isWithinHours(visit("2027-01-02", 10 * 60, 11 * 60), hours)).toBe(false);
  });
});

describe("formatMinutes", () => {
  it("writes 12-hour times", () => {
    expect([0, 480, 720, 1020, 1410].map(formatMinutes)).toEqual([
      "12:00 AM",
      "8:00 AM",
      "12:00 PM",
      "5:00 PM",
      "11:30 PM",
    ]);
  });
});
