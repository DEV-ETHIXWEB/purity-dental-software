import type { Metadata } from "next";
import { PracticeScheduleBoard } from "@/components/receptionist/PracticeScheduleBoard";
import { requirePageRole } from "@/lib/auth/require-portal";
import { practiceAppointmentsOnDay, unresolvedPracticeVisits } from "@/lib/data/appointments";
import { getPracticeHours } from "@/lib/data/organization";
import { listProviders } from "@/lib/data/providers";
import { clinicDayKey } from "@/lib/datetime";
import { instantOnDay, isDayKey } from "@/lib/practice-hours";

export const metadata: Metadata = {
  title: "Schedule",
  description: "Practice-wide appointment calendar across every provider.",
};

export default async function ReceptionistSchedulePage({ searchParams }: PageProps<"/receptionist/schedule">) {
  const session = await requirePageRole(["RECEPTIONIST", "ADMIN"]);
  const { organizationId } = session.user;
  const [hours, { day, book }] = await Promise.all([getPracticeHours(organizationId), searchParams]);
  const todayKey = clinicDayKey(new Date(), hours.timezone);
  const dayKey = typeof day === "string" && isDayKey(day) ? day : todayKey;

  const [appointments, providers, unresolvedPast] = await Promise.all([
    practiceAppointmentsOnDay(organizationId, hours.timezone, instantOnDay(dayKey, 12 * 60, hours.timezone)),
    listProviders(organizationId),
    unresolvedPracticeVisits(organizationId),
  ]);
  const booked = appointments.filter((a) => a.status !== "CANCELLED").length;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-text-primary">Schedule</h1>
        <p className="text-sm text-text-secondary">
          {booked} {booked === 1 ? "appointment" : "appointments"} {dayKey === todayKey ? "today" : "on this day"} across{" "}
          {providers.length} {providers.length === 1 ? "clinician" : "clinicians"}.
        </p>
      </div>

      <PracticeScheduleBoard
        dayKey={dayKey}
        todayKey={todayKey}
        appointments={appointments}
        providers={providers}
        hours={{ openMinutes: hours.openMinutes, closeMinutes: hours.closeMinutes }}
        unresolvedPast={unresolvedPast}
        openBookingOnMount={book === "1"}
      />
    </div>
  );
}
