"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/Card";
import { AppointmentListItem } from "@/components/dentist/AppointmentListItem";
import { cn } from "@/lib/cn";
import type { AppointmentWithPatient } from "@/lib/data/appointments";
import { clinicDayKey, formatClinicDayLong, formatClinicMonthYear } from "@/lib/datetime";
import { addDays } from "@/lib/practice-hours";
import { useClinicTimeZone } from "@/components/shell/ClinicTimeZone";

const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];

export interface UpcomingCardProps {
  /** The weeks around today, so stepping through them needs no request. */
  appointments: AppointmentWithPatient[];
  basePath?: string;
}

/** One week at a time, with the visits on whichever day is picked. Days are the practice's, not the browser's. */
export function UpcomingCard({ appointments, basePath }: UpcomingCardProps) {
  const timeZone = useClinicTimeZone();
  const today = clinicDayKey(new Date(), timeZone);
  const [selected, setSelected] = useState(today);

  // Read at midday UTC, so a day key always means the same calendar day.
  const weekday = (key: string) => new Date(`${key}T12:00:00Z`).getUTCDay();
  const weekStart = addDays(selected, -weekday(selected));
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  const dayAppointments = appointments
    .filter((a) => a.status !== "CANCELLED" && clinicDayKey(a.startTime, timeZone) === selected)
    .sort((a, b) => a.startTime.getTime() - b.startTime.getTime());

  const monthLabel = formatClinicMonthYear(new Date(`${selected}T12:00:00Z`), "UTC");

  return (
    <Card className="animate-rise-in stagger-5 flex h-full flex-col transition-shadow duration-300 ease-out hover:shadow-card-hover">
      <CardHeader className="items-center">
        <CardTitle>Upcoming</CardTitle>
        <div className="flex items-center gap-1 text-sm">
          <button
            type="button"
            onClick={() => setSelected((d) => addDays(d, -7))}
            aria-label="Previous week"
            className="group/prev inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] p-1 text-text-secondary transition-colors duration-200 ease-out hover:bg-surface-muted hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)] sm:min-h-0 sm:min-w-0"
          >
            <ChevronLeft
              className="h-4 w-4 transition-transform duration-200 ease-out group-hover/prev:-translate-x-0.5 motion-reduce:group-hover/prev:translate-x-0"
              aria-hidden="true"
            />
          </button>
          <span className="min-w-[9ch] text-center font-medium text-text-primary">{monthLabel}</span>
          <button
            type="button"
            onClick={() => setSelected((d) => addDays(d, 7))}
            aria-label="Next week"
            className="group/next inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] p-1 text-text-secondary transition-colors duration-200 ease-out hover:bg-surface-muted hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)] sm:min-h-0 sm:min-w-0"
          >
            <ChevronRight
              className="h-4 w-4 transition-transform duration-200 ease-out group-hover/next:translate-x-0.5 motion-reduce:group-hover/next:translate-x-0"
              aria-hidden="true"
            />
          </button>
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <div className="grid grid-cols-7 gap-1 text-center">
          {days.map((d, i) => {
            const isActive = d === selected;
            const isToday = d === today;
            return (
              <button
                key={d}
                type="button"
                onClick={() => setSelected(d)}
                aria-pressed={isActive}
                aria-label={formatClinicDayLong(new Date(`${d}T12:00:00Z`), "UTC")}
                // Seven cells share a phone's width, so `::after` widens each
                // one's touch area into the gaps between them.
                className="group/day relative flex flex-col items-center gap-1 rounded-[var(--radius-md)] py-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)] max-sm:after:absolute max-sm:after:inset-y-0 max-sm:after:-inset-x-0.5 max-sm:after:content-['']"
              >
                <span className="text-[10px] font-medium text-text-secondary transition-colors duration-200 ease-out group-hover/day:text-text-primary">
                  {DAY_LETTERS[i]}
                </span>
                <span
                  /* Re-keyed on selection so the pop animation replays each
                     time a different day becomes the active one. */
                  key={isActive ? "active" : "idle"}
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-full text-sm font-medium",
                    "transition-all duration-200 ease-out group-hover/day:scale-110 motion-reduce:group-hover/day:scale-100",
                    isActive
                      ? "animate-pop-in bg-[var(--color-brand-blue-text)] text-white"
                      : isToday
                        ? "text-[var(--color-brand-blue-text)] group-hover/day:bg-surface-muted"
                        : "text-text-primary group-hover/day:bg-surface-muted",
                  )}
                >
                  {Number(d.slice(8))}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex-1">
          {dayAppointments.length === 0 ? (
            <p className="animate-rise-in py-6 text-center text-sm text-text-secondary">No visits this day.</p>
          ) : (
            <ul className="divide-y divide-border">
              {dayAppointments.map((appt) => (
                <AppointmentListItem key={appt.id} appointment={appt} basePath={basePath} timeZone={timeZone} />
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
