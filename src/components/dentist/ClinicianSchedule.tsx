import { ScheduleBoard } from "@/components/dentist/ScheduleBoard";
import { appointmentsForProvider, appointmentsForProviderOnDay } from "@/lib/data/appointments";
import { getPracticeHours } from "@/lib/data/organization";
import { getProviderById } from "@/lib/data/providers";
import { listWaitlistEntries } from "@/lib/data/waitlist";
import { isUnresolvedPastVisit } from "@/lib/appointment-status";
import { clinicDayKey } from "@/lib/datetime";
import { instantOnDay, isDayKey } from "@/lib/practice-hours";

export interface ClinicianScheduleProps {
  title: string;
  organizationId: string;
  providerId: string;
  basePath?: string;
  /** `?day=YYYY-MM-DD` and `?book=1` from the address. */
  day: string | string[] | undefined;
  book: string | string[] | undefined;
}

/** The dentist's and hygienist's own schedule page. */
export async function ClinicianSchedule({
  title,
  organizationId,
  providerId,
  basePath,
  day,
  book,
}: ClinicianScheduleProps) {
  const hours = await getPracticeHours(organizationId);
  const now = new Date();
  const todayKey = clinicDayKey(now, hours.timezone);
  const dayKey = typeof day === "string" && isDayKey(day) ? day : todayKey;

  const [onDay, all, waitlist, provider] = await Promise.all([
    appointmentsForProviderOnDay(organizationId, providerId, hours.timezone, instantOnDay(dayKey, 12 * 60, hours.timezone)),
    appointmentsForProvider(organizationId, providerId),
    listWaitlistEntries(organizationId),
    getProviderById(organizationId, providerId),
  ]);

  // Split here so both calendars agree on where "now" falls.
  const upcoming = all.filter((a) => a.startTime >= now);
  const past = all.filter((a) => a.startTime < now);
  const booked = onDay.filter((a) => a.status !== "CANCELLED").length;

  return (
    <div className="flex flex-col gap-6">
      <div className="animate-rise-in stagger-0">
        <h1 className="text-2xl font-semibold text-text-primary">{title}</h1>
        <p className="text-sm text-text-secondary">
          {booked} {booked === 1 ? "appointment" : "appointments"} {dayKey === todayKey ? "today" : "on this day"}.
        </p>
      </div>

      <ScheduleBoard
        dayKey={dayKey}
        todayKey={todayKey}
        appointments={onDay}
        upcomingAppointments={upcoming}
        pastAppointments={past}
        waitlist={waitlist}
        hours={{ openMinutes: hours.openMinutes, closeMinutes: hours.closeMinutes }}
        providers={provider ? [provider] : []}
        unresolvedPast={past.filter((a) => isUnresolvedPastVisit(a, now))}
        openBookingOnMount={book === "1"}
        basePath={basePath}
      />
    </div>
  );
}
