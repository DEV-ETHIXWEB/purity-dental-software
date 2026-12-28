"use client";

import type { ReactNode } from "react";
import { Calendar, Clock, User as UserIcon } from "lucide-react";
import { useClinicTimeZone } from "@/components/shell/ClinicTimeZone";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import type { AppointmentStatus } from "@/generated/prisma/client";
import type { PatientVisit } from "@/lib/data/appointments";
import { formatFriendlyDate, formatTime } from "./formatters";

const STATUS: Record<AppointmentStatus, { label: string; tone: BadgeTone }> = {
  SCHEDULED: { label: "Booked", tone: "info" },
  CONFIRMED: { label: "Confirmed", tone: "brand-blue" },
  CHECKED_IN: { label: "Checked in", tone: "brand-teal" },
  IN_PROGRESS: { label: "In progress", tone: "warning" },
  COMPLETED: { label: "Completed", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
  NO_SHOW: { label: "Missed", tone: "error" },
};

export interface AppointmentCardProps {
  visit: PatientVisit;
  /**
   * Off for a past visit the practice hasn't closed yet: calling it "Booked"
   * would be wrong, and only they know whether it happened.
   */
  showStatus?: boolean;
  action?: ReactNode;
}

export function AppointmentCard({ visit, showStatus = true, action }: AppointmentCardProps) {
  const timeZone = useClinicTimeZone();
  const status = STATUS[visit.status];
  return (
    <Card className="p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-text-primary">{visit.procedureType}</h3>
            {showStatus && <Badge tone={status.tone}>{status.label}</Badge>}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-text-secondary">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-4 w-4" aria-hidden="true" />
              {formatFriendlyDate(visit.startTime, timeZone)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4" aria-hidden="true" />
              {formatTime(visit.startTime, timeZone)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <UserIcon className="h-4 w-4" aria-hidden="true" />
              {visit.provider.name}
            </span>
          </div>
        </div>
        {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
      </div>
    </Card>
  );
}
