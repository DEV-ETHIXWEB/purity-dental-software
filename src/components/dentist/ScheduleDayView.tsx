"use client";

import { useState } from "react";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { VisitActions, type VisitActionsProps } from "@/components/dentist/VisitActions";
import { STATUS_ACCENT, STATUS_LABEL, STATUS_TONE } from "@/components/dentist/appointment-status-style";
import { cn } from "@/lib/cn";
import { patientFullName } from "@/lib/patient-format";
import { clinicDayKey, clinicHour, formatClinicTime } from "@/lib/datetime";
import {
  SLOT_FREE_STATUSES,
  displayStatusLabel,
  isClosedVisit,
  isUnresolvedPastVisit,
} from "@/lib/appointment-status";
import { boardHours, type PracticeHours } from "@/lib/practice-hours";
import type { AppointmentWithPatient } from "@/lib/data/appointments";
import type { Provider } from "@/lib/provider";
import { isSchedulePayload, readDragPayload, writeDragPayload } from "@/components/dentist/schedule-dnd";

function hourLabel(hour: number) {
  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${displayHour}:00 ${period}`;
}

export interface ScheduleDayViewProps {
  /** The practice day on screen, as "YYYY-MM-DD". */
  dayKey: string;
  /** The front desk's board also names the clinician on each visit. */
  appointments: (AppointmentWithPatient & { provider?: Provider })[];
  /** Hour rows have to agree with the practice's timezone, or a visit lands in the wrong one. */
  timeZone: string;
  hours: Pick<PracticeHours, "openMinutes" | "closeMinutes">;
  /** Portal route prefix for patient profile links (e.g. "/hygienist"). */
  basePath?: string;
  /** Book a waitlist entry into this exact hour. Omit to refuse waitlist drops. */
  onDropWaitlist?: (waitlistEntryId: string, hour: number) => void;
  /** Move an appointment already on the board into this hour. Omit to pin appointments in place. */
  onMoveAppointment?: (appointmentId: string, hour: number) => void;
  onMove: VisitActionsProps["onMove"];
  onResult: VisitActionsProps["onResult"];
  /** A write is in flight, so drops are refused until it settles. */
  busy?: boolean;
}

/**
 * Single-day agenda: hourly slots down the left, appointments within.
 *
 * Every hour is its own drop target, so a patient lands in the slot they were
 * dropped on. Dragging is only a shortcut: it doesn't exist on touch or from a
 * keyboard, so each visit's menu can do the same move.
 */
export function ScheduleDayView({
  dayKey,
  appointments,
  timeZone,
  hours: openingHours,
  basePath = "",
  onDropWaitlist,
  onMoveAppointment,
  onMove,
  onResult,
  busy = false,
}: ScheduleDayViewProps) {
  const [dragHour, setDragHour] = useState<number | null>(null);
  const acceptsDrops = Boolean(onDropWaitlist || onMoveAppointment);

  const now = new Date();
  const isToday = dayKey === clinicDayKey(now, timeZone);
  const currentHour = clinicHour(now, timeZone);

  const bookedByHour = new Map<number, typeof appointments>();
  for (const appt of appointments) {
    const hour = clinicHour(appt.startTime, timeZone);
    const list = bookedByHour.get(hour) ?? [];
    list.push(appt);
    bookedByHour.set(hour, list);
  }

  const hours = boardHours(openingHours, [...bookedByHour.keys()]);

  return (
    <ol className="flex flex-col divide-y divide-border border-y border-border">
      {hours.map((hour) => {
        const slotAppointments = bookedByHour.get(hour) ?? [];
        // A cancelled visit or a no-show stays listed, but the hour is free again.
        const isOpen = slotAppointments.every((a) => SLOT_FREE_STATUSES.includes(a.status));
        const isNow = isToday && hour === currentHour;
        return (
          <li
            key={hour}
            onDragOver={
              acceptsDrops
                ? (e) => {
                    // Only claim drags that came from this board; anything
                    // else must fall through to the browser's default.
                    if (busy || !isSchedulePayload(e.dataTransfer)) return;
                    e.preventDefault();
                    setDragHour(hour);
                  }
                : undefined
            }
            onDragLeave={
              acceptsDrops
                ? (e) => {
                    // Ignore the leave events fired while crossing this
                    // row's own children, or the highlight strobes.
                    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                    setDragHour((current) => (current === hour ? null : current));
                  }
                : undefined
            }
            onDrop={
              acceptsDrops
                ? (e) => {
                    e.preventDefault();
                    setDragHour(null);
                    if (busy) return;
                    const payload = readDragPayload(e.dataTransfer);
                    if (!payload) return;
                    if (payload.kind === "waitlist") onDropWaitlist?.(payload.id, hour);
                    else onMoveAppointment?.(payload.id, hour);
                  }
                : undefined
            }
            className={cn(
              "-mx-2 flex min-h-11 gap-3 rounded-[var(--radius-md)] px-2 py-1.5 sm:gap-4",
              "transition-colors duration-200 ease-out hover:bg-surface-muted/70",
              isNow && "bg-info-bg/40",
              dragHour === hour && "bg-info-bg ring-2 ring-inset ring-[var(--color-brand-blue)]",
            )}
          >
            <span
              className={cn(
                "flex w-16 shrink-0 items-start gap-1.5 pt-2 text-xs font-medium sm:w-20",
                isNow ? "text-[var(--color-brand-blue-text)]" : "text-text-secondary",
              )}
            >
              {isNow && (
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-brand-blue)]" aria-hidden="true" />
              )}
              {hourLabel(hour)}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              {slotAppointments.map((appt) => {
                const name = patientFullName(appt.patient);
                const canDrag = Boolean(onMoveAppointment) && !busy && !isClosedVisit(appt.status);
                const isOver = SLOT_FREE_STATUSES.includes(appt.status);
                return (
                  <div
                    key={appt.id}
                    draggable={canDrag}
                    onDragStart={
                      canDrag ? (e) => writeDragPayload(e.dataTransfer, { kind: "appointment", id: appt.id }) : undefined
                    }
                    onDragEnd={() => setDragHour(null)}
                    className={cn(
                      // Wraps rather than squeezes: the name keeps at least
                      // `basis-40`, and the status drops below it when a
                      // phone or a narrow column can't fit both.
                      "flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-[var(--radius-md)] border border-l-[3px] border-border bg-surface-muted px-3 py-2",
                      canDrag && "cursor-grab active:cursor-grabbing",
                      "transition-colors duration-200 ease-out hover:border-border-strong hover:bg-surface hover:shadow-card",
                      STATUS_ACCENT[appt.status],
                      appt.status === "IN_PROGRESS" && "bg-warning-bg/50 ring-1 ring-[var(--color-warning)]/35",
                    )}
                  >
                    <div className="flex min-w-0 flex-1 basis-40 items-start gap-3">
                      <Avatar name={name} src={appt.patient.photoUrl} size="sm" />
                      <div className="min-w-0">
                        {/* Never truncated: who the visit is for is the one thing
                            this row can't afford to cut short. */}
                        <p className="text-sm font-medium text-text-primary [overflow-wrap:anywhere]">
                          <Link
                            href={`${basePath}/patients/${appt.patient.id}`}
                            draggable={false}
                            className="rounded-[var(--radius-sm)] hover:text-[var(--color-brand-blue-text)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
                          >
                            {name}
                          </Link>
                        </p>
                        <p className="text-xs text-text-secondary">
                          {formatClinicTime(appt.startTime, timeZone)} to {formatClinicTime(appt.endTime, timeZone)}
                          {" · "}
                          {appt.procedureType}
                          {appt.provider && ` · ${appt.provider.name}`}
                        </p>
                        {!isOver && appt.patient.medicalAlerts.length > 0 && (
                          <p className="mt-0.5 flex items-start gap-1 text-xs font-medium text-error-text">
                            <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="[overflow-wrap:anywhere]">{appt.patient.medicalAlerts.join(", ")}</span>
                          </p>
                        )}
                        {!isOver && appt.notes && (
                          <p className="mt-0.5 text-xs text-text-secondary [overflow-wrap:anywhere]">
                            Note: {appt.notes}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <Badge tone={isUnresolvedPastVisit(appt) ? "warning" : STATUS_TONE[appt.status]}>
                        {displayStatusLabel(appt, STATUS_LABEL)}
                      </Badge>
                      <VisitActions appointment={appt} onMove={onMove} onResult={onResult} />
                    </div>
                  </div>
                );
              })}
              {isOpen && (
                <div className="flex min-h-8 flex-1 items-center rounded-[var(--radius-sm)] border border-dashed border-border px-2 text-xs text-text-secondary">
                  {dragHour === hour ? "Drop here" : "Open"}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
