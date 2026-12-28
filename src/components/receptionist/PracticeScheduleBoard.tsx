"use client";

import { useState } from "react";
import { Card, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { BoardNotice } from "@/components/dentist/BoardNotice";
import { DayNav } from "@/components/dentist/DayNav";
import { MoveVisitModal } from "@/components/dentist/MoveVisitModal";
import { NeedsAttentionPanel } from "@/components/dentist/NeedsAttentionPanel";
import { NewAppointmentModal } from "@/components/dentist/NewAppointmentModal";
import { ScheduleDayView } from "@/components/dentist/ScheduleDayView";
import { useScheduleBoard } from "@/components/dentist/use-schedule-board";
import { useClinicTimeZone } from "@/components/shell/ClinicTimeZone";
import { useCan } from "@/components/auth/Permissions";
import { cn } from "@/lib/cn";
import { formatClinicDayLong } from "@/lib/datetime";
import { toTimeField, type PracticeHours } from "@/lib/practice-hours";
import type { AppointmentWithPatient, AppointmentWithPatientAndProvider } from "@/lib/data/appointments";
import type { Provider } from "@/lib/provider";

export interface PracticeScheduleBoardProps {
  /** The practice day on screen, as "YYYY-MM-DD". */
  dayKey: string;
  todayKey: string;
  appointments: AppointmentWithPatientAndProvider[];
  providers: Provider[];
  hours: Pick<PracticeHours, "openMinutes" | "closeMinutes">;
  /** Past visits still in an open status, for the "Needs attention" queue. */
  unresolvedPast: AppointmentWithPatient[];
  /** Opens the booking window straight away (the dashboard's "Book Appointment" lands here with `?book=1`). */
  openBookingOnMount?: boolean;
}

/** The front desk's day: every clinician at once, or one at a time. */
export function PracticeScheduleBoard({
  dayKey,
  todayKey,
  appointments,
  providers,
  hours,
  unresolvedPast,
  openBookingOnMount = false,
}: PracticeScheduleBoardProps) {
  const timeZone = useClinicTimeZone();
  // Without `schedule.manage` the day stays readable, minus every way to change it.
  const mayBook = useCan()("schedule.manage") && providers.length > 0;
  const board = useScheduleBoard({ dayKey, timeZone, bookingRequested: openBookingOnMount && mayBook });
  const [providerFilter, setProviderFilter] = useState<string>("ALL");

  const filtered =
    providerFilter === "ALL" ? appointments : appointments.filter((a) => a.providerId === providerFilter);

  return (
    <div className="flex flex-col gap-6">
      <NeedsAttentionPanel appointments={unresolvedPast} />

      <Card>
        <CardContent>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-text-primary">
              {formatClinicDayLong(board.instantForHour(12), timeZone)}
            </h2>
            <div className="flex flex-wrap items-center gap-3">
              <DayNav dayKey={dayKey} todayKey={todayKey} />
              {mayBook && (
                <Button size="sm" onClick={board.openBooking}>
                  New appointment
                </Button>
              )}
            </div>
          </div>
          <div
            role="group"
            aria-label="Show visits for"
            className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {[{ id: "ALL", name: "All clinicians" }, ...providers].map((provider) => (
              <button
                key={provider.id}
                type="button"
                aria-pressed={providerFilter === provider.id}
                onClick={() => setProviderFilter(provider.id)}
                className={cn(
                  "inline-flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-[var(--radius-md)] px-3.5 py-1.5 text-sm font-medium transition-colors sm:min-h-0",
                  "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]",
                  providerFilter === provider.id
                    ? "bg-surface-sunken text-text-primary"
                    : "text-text-secondary hover:text-text-primary",
                )}
              >
                {provider.name}
              </button>
            ))}
          </div>

          <ScheduleDayView
            dayKey={dayKey}
            appointments={filtered}
            timeZone={timeZone}
            hours={hours}
            basePath="/receptionist"
            onMoveAppointment={mayBook ? board.moveToHour : undefined}
            onMove={board.setMoving}
            onResult={board.setNotice}
            busy={board.busy}
          />
          <BoardNotice notice={board.notice} />
        </CardContent>
      </Card>

      <NewAppointmentModal
        open={board.bookingOpen}
        onClose={board.closeBooking}
        onBooked={(text) => board.setNotice({ text, tone: "success" })}
        providers={providers}
        defaultProviderId={providerFilter === "ALL" ? undefined : providerFilter}
        defaultDate={dayKey < todayKey ? todayKey : dayKey}
        defaultTime={toTimeField(hours.openMinutes)}
      />
      {board.moving && (
        <MoveVisitModal
          key={board.moving.id}
          appointment={board.moving}
          providers={providers}
          onClose={() => board.setMoving(null)}
          onMoved={(text) => {
            board.setMoving(null);
            board.setNotice({ text, tone: "success" });
          }}
        />
      )}
    </div>
  );
}
