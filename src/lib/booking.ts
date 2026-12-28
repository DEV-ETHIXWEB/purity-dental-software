import type { SlotConflict } from "@/lib/data/appointments";

/** The longest note kept with a visit. */
export const VISIT_NOTES_MAX = 1000;

/**
 * Staff can book for right now, a walk-in included, but not into the past. The
 * schedule works in whole hours, so anything in the current hour still counts.
 */
export function isPastBooking(startTime: Date, now: Date = new Date()): boolean {
  return startTime.getTime() <= now.getTime() - 60 * 60_000;
}

/** Why a slot was refused, for staff. */
export function slotTakenMessage(conflict: SlotConflict, providerName = "That clinician"): string {
  return conflict === "provider"
    ? `${providerName} already has an appointment at that time.`
    : "This patient already has another visit at that time.";
}
