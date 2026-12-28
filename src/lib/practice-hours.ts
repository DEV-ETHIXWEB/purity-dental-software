import { clinicDayKey, clinicParts, instantFromClinicWallClock } from "@/lib/datetime";

/**
 * When the practice is open, and which times are free to book.
 *
 * Pure functions over plain data so the rules can be tested without a
 * database, and so the booking window and the server work from one answer.
 */

export interface PracticeHours {
  timezone: string;
  /** Minutes after midnight on the practice's clock. */
  openMinutes: number;
  closeMinutes: number;
  /** Open weekdays, 0 = Sunday. */
  workDays: number[];
  /** Closed days, as "YYYY-MM-DD". */
  closedDates: string[];
}

export interface TimeRange {
  startTime: Date;
  endTime: Date;
}

/** How far ahead patients can book online. */
export const BOOKING_WINDOW_DAYS = 90;
/** The shortest notice a patient can give online. */
export const BOOKING_NOTICE_MINUTES = 120;
/** Times offered start on the hour and half hour. */
const SLOT_STEP_MINUTES = 30;

export const WEEKDAY_LABELS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

function keyParts(dayKey: string): [number, number, number] | null {
  const match = DAY_KEY.exec(dayKey);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  // Refuses days that don't exist, such as 30 February.
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? [year, month, day] : null;
}

export function isDayKey(value: string): boolean {
  return keyParts(value) !== null;
}

/** The calendar day `days` after `dayKey`. */
export function addDays(dayKey: string, days: number): string {
  const [year, month, day] = keyParts(dayKey) ?? [1970, 1, 1];
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** The instant the practice's clock reads `minutes` after midnight on `dayKey`. */
export function instantOnDay(dayKey: string, minutes: number, timeZone: string): Date {
  const [year, month, day] = keyParts(dayKey) ?? [1970, 1, 1];
  return instantFromClinicWallClock(year, month, day, Math.floor(minutes / 60), minutes % 60, timeZone);
}

export function isOpenDay(dayKey: string, hours: PracticeHours): boolean {
  const parts = keyParts(dayKey);
  if (!parts || hours.closedDates.includes(dayKey)) return false;
  return hours.workDays.includes(new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay());
}

/** Whether a visit fits inside one open day. */
export function isWithinHours({ startTime, endTime }: TimeRange, hours: PracticeHours): boolean {
  const dayKey = clinicDayKey(startTime, hours.timezone);
  if (!isOpenDay(dayKey, hours) || clinicDayKey(endTime, hours.timezone) !== dayKey) return false;
  const start = clinicParts(startTime, hours.timezone);
  const end = clinicParts(endTime, hours.timezone);
  return (
    start.hour * 60 + start.minute >= hours.openMinutes &&
    end.hour * 60 + end.minute <= hours.closeMinutes
  );
}

/** Start times on `dayKey` where a visit of this length fits the opening hours and overlaps nothing in `busy`. */
export function openingsForDay(params: {
  dayKey: string;
  hours: PracticeHours;
  busy: TimeRange[];
  durationMinutes: number;
  now: Date;
}): Date[] {
  const { dayKey, hours, busy, durationMinutes, now } = params;
  if (!isOpenDay(dayKey, hours)) return [];

  const earliest = now.getTime() + BOOKING_NOTICE_MINUTES * 60_000;
  const openings: Date[] = [];
  const first = Math.ceil(hours.openMinutes / SLOT_STEP_MINUTES) * SLOT_STEP_MINUTES;
  for (let minutes = first; minutes + durationMinutes <= hours.closeMinutes; minutes += SLOT_STEP_MINUTES) {
    const startTime = instantOnDay(dayKey, minutes, hours.timezone);
    const endTime = new Date(startTime.getTime() + durationMinutes * 60_000);
    if (startTime.getTime() < earliest) continue;
    if (busy.some((b) => b.startTime < endTime && b.endTime > startTime)) continue;
    openings.push(startTime);
  }
  return openings;
}

/** Minutes after midnight for "14:30", as a time field gives it. Null if it isn't a time. */
export function parseTime(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** "HH:MM" for a time field. */
export function toTimeField(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** The hours a day board shows: opening to closing, stretched to fit anything booked outside them. */
export function boardHours(
  hours: Pick<PracticeHours, "openMinutes" | "closeMinutes">,
  bookedHours: number[],
): number[] {
  const first = Math.min(Math.floor(hours.openMinutes / 60), ...bookedHours);
  const last = Math.max(Math.ceil(hours.closeMinutes / 60) - 1, ...bookedHours);
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

/** "8:00 AM" for 480. */
export function formatMinutes(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  return `${hour % 12 === 0 ? 12 : hour % 12}:${String(minutes % 60).padStart(2, "0")} ${hour >= 12 && hour < 24 ? "PM" : "AM"}`;
}
