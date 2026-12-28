import type { Metadata } from "next";
import Link from "next/link";
import { CalendarPlus } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/Card";
import { FrontDeskStatsRow } from "@/components/receptionist/FrontDeskStatsRow";
import { TodaysVisitsList } from "@/components/receptionist/TodaysVisitsList";
import { FollowUpsCard } from "@/components/dentist/FollowUpsCard";
import { requirePageRole } from "@/lib/auth/require-portal";
import { hasPermission } from "@/lib/auth/permissions";
import { practiceAppointmentsOnDay } from "@/lib/data/appointments";
import { listFollowUps, recentlyRemindedPatientIds } from "@/lib/data/patients";
import { clinicTimeZone } from "@/lib/data/organization";

export const metadata: Metadata = {
  title: "Front Desk Dashboard",
  description: "Today's visits, check-in status, and quick front-desk actions.",
};

export default async function ReceptionistDashboardPage() {
  const session = await requirePageRole(["RECEPTIONIST", "ADMIN"]);
  const timeZone = await clinicTimeZone(session.user.organizationId);
  const { organizationId } = session.user;

  const [today, followUps] = await Promise.all([
    practiceAppointmentsOnDay(organizationId, timeZone),
    listFollowUps(organizationId),
  ]);

  // Which follow-ups already had a reminder inside the cooldown, so the
  // button renders as "Reminded" instead of inviting a refused send.
  const remindedPatientIds = [
    ...(await recentlyRemindedPatientIds(
      organizationId,
      followUps.map((p) => p.id),
    )),
  ];

  const booked = today.filter((a) => a.status !== "CANCELLED").length;
  const canBook = hasPermission(session.user, "schedule.manage");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-text-primary">Front Desk</h1>
          <p className="text-sm text-text-secondary">
            {booked} {booked === 1 ? "visit" : "visits"} across the practice today.
          </p>
        </div>
        {/*
          * `?book=1` opens the booking modal on the schedule board, and the
          * board suppresses it without `schedule.manage` — so for a front
          * desk that may not book, this CTA would land on a page that does
          * nothing. A Server Component, so it reads the permission directly
          * rather than through `useCan`.
          */}
        {canBook && (
          <Link
            href="/receptionist/schedule?book=1"
            className="inline-flex h-10 items-center gap-2 self-start rounded-[var(--radius-lg)] border border-border bg-transparent px-4 text-sm font-medium text-text-primary transition-colors hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
          >
            <CalendarPlus className="h-4 w-4" aria-hidden="true" />
            Book Appointment
          </Link>
        )}
      </div>

      <FrontDeskStatsRow todaysAppointments={today} />

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-3">
        <Card className="flex flex-col lg:col-span-2">
          <CardHeader>
            <CardTitle>Today&apos;s Visits</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col">
            <TodaysVisitsList appointments={today} timeZone={timeZone} />
          </CardContent>
        </Card>

        <FollowUpsCard patients={followUps} remindedPatientIds={remindedPatientIds} />
      </div>
    </div>
  );
}
