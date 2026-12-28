"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { moveAppointment } from "@/lib/actions/move-appointment";
import { instantOnDay } from "@/lib/practice-hours";
import type { AppointmentWithPatient } from "@/lib/data/appointments";
import type { Notice } from "@/components/dentist/BoardNotice";

/** What every schedule board shares: its status line, dropping a visit on another hour, and the two windows. */
export function useScheduleBoard(params: { dayKey: string; timeZone: string; bookingRequested: boolean }) {
  const { dayKey, timeZone, bookingRequested } = params;
  const router = useRouter();
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [moving, setMoving] = useState<AppointmentWithPatient | null>(null);
  const [bookingOpen, setBookingOpen] = useState(bookingRequested);

  // "New Appointment" in the top bar only changes the address when this board is already open.
  const [wasRequested, setWasRequested] = useState(bookingRequested);
  if (bookingRequested !== wasRequested) {
    setWasRequested(bookingRequested);
    if (bookingRequested) setBookingOpen(true);
  }

  function closeBooking() {
    setBookingOpen(false);
    // Take `?book=1` off, or refreshing would open the window again.
    if (bookingRequested) router.replace(pathname, { scroll: false });
  }

  /** The instant this board's day reads `hour:00` on the practice's clock. */
  const instantForHour = (hour: number) => instantOnDay(dayKey, hour * 60, timeZone);

  /** Runs one write at a time and reports how it went. */
  async function run(action: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await action();
      setNotice(result.ok ? { text: done, tone: "success" } : { text: result.error ?? "That didn't save.", tone: "error" });
      router.refresh();
    } catch {
      setNotice({ text: "That didn't save. Check your connection and try again.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  const moveToHour = (appointmentId: string, hour: number) =>
    run(() => moveAppointment({ appointmentId, startTime: instantForHour(hour).toISOString() }), "Appointment moved.");

  return {
    busy,
    notice,
    setNotice,
    moving,
    setMoving,
    bookingOpen,
    openBooking: () => setBookingOpen(true),
    closeBooking,
    instantForHour,
    run,
    moveToHour,
  };
}
