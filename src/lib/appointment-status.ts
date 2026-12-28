import type { AppointmentStatus } from "@/generated/prisma/client";
import { clinicDayKey } from "@/lib/datetime";

/**
 * Appointment lifecycle helpers shared by the staff portals.
 *
 * Nothing in this app ever moved a booking out of its scheduled state. A visit
 * booked for last month still read "Scheduled" weeks later, two patients had
 * been sitting in "Checked In" since August, and the dashboards' completed /
 * on-time / revenue figures counted almost nothing because only one row in the
 * whole practice had ever reached COMPLETED.
 *
 * The fix is deliberately *not* a job that flips past bookings to NO_SHOW on a
 * timer. Whether a patient actually turned up is a clinical fact the software
 * doesn't know, and inventing it would put wrong history on a medical record.
 * Instead a past-but-unresolved visit is surfaced as "Needs attention", and a
 * human closes it out with `resolveAppointment`.
 */

/** Statuses that still expect something to happen. A past visit in one of these is unresolved. */
const OPEN_STATUSES: readonly AppointmentStatus[] = [
  "SCHEDULED",
  "CONFIRMED",
  "CHECKED_IN",
  "IN_PROGRESS",
];

/** The two ways a visit can be closed out once its time has passed. */
export type AppointmentOutcome = Extract<AppointmentStatus, "COMPLETED" | "NO_SHOW">;

export const OUTCOME_LABEL: Record<AppointmentOutcome, string> = {
  COMPLETED: "Completed",
  NO_SHOW: "No show",
};

/**
 * A booking whose time has passed while it was still waiting on something.
 * Reads `endTime`, not `startTime` — a visit that is merely running late
 * hasn't been missed yet.
 */
export function isUnresolvedPastVisit(
  appointment: { status: AppointmentStatus; endTime: Date },
  now: Date = new Date(),
): boolean {
  return OPEN_STATUSES.includes(appointment.status) && appointment.endTime.getTime() < now.getTime();
}

/**
 * What to show on a badge for this appointment. Identical to the stored status
 * except for the unresolved-past case, which every staff surface should call
 * out rather than quietly presenting as an ordinary future booking.
 */
export function displayStatusLabel(
  appointment: { status: AppointmentStatus; endTime: Date },
  statusLabels: Record<AppointmentStatus, string>,
  now: Date = new Date(),
): string {
  return isUnresolvedPastVisit(appointment, now) ? "Missed" : statusLabels[appointment.status];
}

/** A visit that is over or called off. It can't be moved, and it no longer needs its slot (unless it happened). */
export function isClosedVisit(status: AppointmentStatus): boolean {
  return !OPEN_STATUSES.includes(status);
}

/** Statuses that free the slot for someone else. */
export const SLOT_FREE_STATUSES: AppointmentStatus[] = ["CANCELLED", "NO_SHOW"];

export interface StatusStep {
  to: AppointmentStatus;
  label: string;
  /** Puts a mistake right rather than moving the visit along. */
  undo?: boolean;
}

/** Where a visit can go from each status, the usual next step first. */
const STEPS: Record<AppointmentStatus, StatusStep[]> = {
  SCHEDULED: [
    { to: "CHECKED_IN", label: "Check in" },
    { to: "CONFIRMED", label: "Confirm" },
    { to: "NO_SHOW", label: "Mark as no show" },
    { to: "CANCELLED", label: "Cancel visit" },
  ],
  CONFIRMED: [
    { to: "CHECKED_IN", label: "Check in" },
    { to: "NO_SHOW", label: "Mark as no show" },
    { to: "CANCELLED", label: "Cancel visit" },
    { to: "SCHEDULED", label: "Undo confirm", undo: true },
  ],
  CHECKED_IN: [
    { to: "IN_PROGRESS", label: "Start visit" },
    { to: "CANCELLED", label: "Cancel visit" },
    { to: "CONFIRMED", label: "Undo check in", undo: true },
  ],
  IN_PROGRESS: [
    { to: "COMPLETED", label: "Complete" },
    { to: "CHECKED_IN", label: "Undo start", undo: true },
  ],
  COMPLETED: [{ to: "IN_PROGRESS", label: "Reopen visit", undo: true }],
  CANCELLED: [{ to: "SCHEDULED", label: "Restore visit", undo: true }],
  NO_SHOW: [{ to: "CHECKED_IN", label: "Arrived late", undo: true }],
};

/**
 * The status changes that make sense for this visit right now. Patients can
 * only be checked in, seen or finished on the day, a no show needs the start
 * time to have passed, and a cancelled visit only comes back if it is still ahead.
 */
export function statusSteps(
  visit: { status: AppointmentStatus; startTime: Date },
  timeZone: string,
  now: Date = new Date(),
): StatusStep[] {
  const isToday = clinicDayKey(visit.startTime, timeZone) === clinicDayKey(now, timeZone);
  const hasStarted = visit.startTime <= now;
  return STEPS[visit.status].filter(({ to }) => {
    switch (to) {
      case "CHECKED_IN":
      case "IN_PROGRESS":
      case "COMPLETED":
        return isToday;
      case "NO_SHOW":
        return hasStarted;
      case "SCHEDULED":
      case "CONFIRMED":
        return visit.status === "CANCELLED" ? !hasStarted : isToday || !hasStarted;
      case "CANCELLED":
        return isToday || !hasStarted;
    }
  });
}

/** Treatment starting within this long of the booked time counts as on time. */
const ON_TIME_MINUTES = 15;

export function startedOnTime(startTime: Date, startedAt: Date | null): boolean | null {
  return startedAt && startedAt.getTime() - startTime.getTime() <= ON_TIME_MINUTES * 60_000
    ? true
    : startedAt
      ? false
      : null;
}
