import "server-only";
import { prisma } from "@/lib/prisma";
import { SLOT_FREE_STATUSES } from "@/lib/appointment-status";
import { clinicDayKey } from "@/lib/datetime";
import {
  BOOKING_WINDOW_DAYS,
  addDays,
  instantOnDay,
  openingsForDay,
  type PracticeHours,
} from "@/lib/practice-hours";

export interface DayOpenings {
  dayKey: string;
  times: Date[];
}

/**
 * The next days with a free time for this patient and clinician, worked out
 * from the opening hours, the closed dates and everything already booked.
 */
export async function nextOpenings(params: {
  organizationId: string;
  providerId: string;
  patientId: string;
  hours: PracticeHours;
  durationMinutes: number;
  /** Look from this practice day on. Defaults to today. */
  fromDay?: string;
  /** A visit being moved doesn't block its own new time. */
  movingAppointmentId?: string;
  maxDays?: number;
}): Promise<DayOpenings[]> {
  const { hours, maxDays = 5 } = params;
  const now = new Date();
  const today = clinicDayKey(now, hours.timezone);
  const lastDay = addDays(today, BOOKING_WINDOW_DAYS);
  const firstDay = params.fromDay && params.fromDay > today ? params.fromDay : today;
  if (firstDay > lastDay) return [];

  const busy = await prisma.appointment.findMany({
    where: {
      organizationId: params.organizationId,
      OR: [{ providerId: params.providerId }, { patientId: params.patientId }],
      status: { notIn: SLOT_FREE_STATUSES },
      startTime: { lt: instantOnDay(addDays(lastDay, 1), 0, hours.timezone) },
      endTime: { gt: instantOnDay(firstDay, 0, hours.timezone) },
      ...(params.movingAppointmentId ? { id: { not: params.movingAppointmentId } } : {}),
    },
    select: { startTime: true, endTime: true },
  });

  const days: DayOpenings[] = [];
  for (let dayKey = firstDay; dayKey <= lastDay && days.length < maxDays; dayKey = addDays(dayKey, 1)) {
    const times = openingsForDay({
      dayKey,
      hours,
      busy,
      durationMinutes: params.durationMinutes,
      now,
    });
    if (times.length > 0) days.push({ dayKey, times });
  }
  return days;
}
