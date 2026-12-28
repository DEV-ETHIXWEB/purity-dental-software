"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarIconFilled } from "@/components/ui/icons/purity-icons";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { BoardNotice, type Notice } from "@/components/dentist/BoardNotice";
import { STATUS_LABEL, STATUS_TONE } from "@/components/dentist/appointment-status-style";
import { VisitActions } from "@/components/dentist/VisitActions";
import { displayStatusLabel, isUnresolvedPastVisit } from "@/lib/appointment-status";
import { patientFullName } from "@/lib/patient-format";
import type { AppointmentWithPatientAndProvider } from "@/lib/data/appointments";
import { formatClinicTime } from "@/lib/datetime";

/** Today's visits across the practice: the front desk's worklist, with check-in on each row. */
export function TodaysVisitsList({
  appointments,
  timeZone,
}: {
  appointments: AppointmentWithPatientAndProvider[];
  timeZone: string;
}) {
  const [notice, setNotice] = useState<Notice | null>(null);

  if (appointments.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-[var(--radius-lg)] border border-dashed border-border-strong py-12 text-center">
        <CalendarIconFilled className="h-8 w-8" aria-hidden="true" />
        <p className="text-sm font-medium text-text-primary">No visits scheduled today</p>
        <p className="max-w-xs text-xs text-text-secondary">
          Appointments booked for today will appear here as patients check in.
        </p>
      </div>
    );
  }

  return (
    <>
      <ul className="flex-1 divide-y divide-border">
        {appointments.map((appt) => {
          const name = patientFullName(appt.patient);
          return (
            <li key={appt.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
              <div className="flex min-w-0 flex-1 basis-60 items-start gap-3">
                <div className="w-16 shrink-0 pt-0.5 text-sm font-medium text-text-secondary">
                  {formatClinicTime(appt.startTime, timeZone)}
                </div>
                <Avatar name={name} src={appt.patient.photoUrl} size="sm" />
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/receptionist/patients/${appt.patient.id}`}
                    className="touch-link rounded-[var(--radius-sm)] text-sm font-medium text-text-primary [overflow-wrap:anywhere] hover:text-[var(--color-brand-blue-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
                  >
                    {name}
                  </Link>
                  <p className="text-xs text-text-secondary">
                    {appt.procedureType} · {appt.provider.name}
                  </p>
                </div>
              </div>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <Badge tone={isUnresolvedPastVisit(appt) ? "warning" : STATUS_TONE[appt.status]}>
                  {displayStatusLabel(appt, STATUS_LABEL)}
                </Badge>
                <VisitActions appointment={appt} onResult={setNotice} />
              </div>
            </li>
          );
        })}
      </ul>
      <BoardNotice notice={notice} />
    </>
  );
}
