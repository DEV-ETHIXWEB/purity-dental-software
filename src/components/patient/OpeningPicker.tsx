"use client";

import { useEffect, useId, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useClinicTimeZone } from "@/components/shell/ClinicTimeZone";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { listOpenings } from "@/lib/actions/patient-appointments";
import { cn } from "@/lib/cn";
import { addDays } from "@/lib/practice-hours";
import type { DayOpenings } from "@/lib/data/openings";
import { formatDayChip, formatFriendlyDate, formatTime } from "./formatters";

export type OpeningsFor = { providerId: string; procedureType: string } | { appointmentId: string };

export interface OpeningPickerProps {
  /** A new visit, or the one being moved. Give the picker a new `key` when this changes. */
  search: OpeningsFor;
  value: Date | null;
  onChange: (time: Date | null) => void;
}

const CHOICE =
  "min-h-11 rounded-[var(--radius-md)] border px-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]";
const CHOSEN = "border-[var(--color-brand-blue)] bg-info-bg text-info-text";
const OPEN = "border-border bg-surface text-text-primary hover:bg-surface-muted";

/** Days and times that are really free, from the practice's hours and schedule. */
export function OpeningPicker({ search, value, onChange }: OpeningPickerProps) {
  const timeZone = useClinicTimeZone();
  const labelId = useId();
  /** The first day of each page seen so far. The first page starts today. */
  const [pages, setPages] = useState<(string | undefined)[]>([undefined]);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ days: DayOpenings[] } | { error: string } | null>(null);
  const [dayKey, setDayKey] = useState<string | null>(null);

  const fromDay = pages[pages.length - 1];
  const searchKey = JSON.stringify(search);

  useEffect(() => {
    let stale = false;
    listOpenings({ ...(JSON.parse(searchKey) as OpeningsFor), fromDay })
      .catch(() => ({ ok: false, days: undefined, error: undefined }))
      .then((answer) => {
        if (stale) return;
        if (!answer.ok || !answer.days) {
          setResult({ error: answer.error ?? "Couldn't load open times. Please try again." });
          return;
        }
        setResult({ days: answer.days });
        setDayKey(answer.days[0]?.dayKey ?? null);
      });
    return () => {
      stale = true;
    };
  }, [searchKey, fromDay, attempt]);

  function goTo(next: (string | undefined)[]) {
    setPages(next);
    setResult(null);
    onChange(null);
  }

  if (!result) {
    return (
      <div className="flex flex-col gap-3" role="status" aria-label="Loading open times">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {[0, 1, 2, 3, 4].map((n) => (
            <Skeleton key={n} className="h-14" />
          ))}
        </div>
        <Skeleton className="h-24" />
      </div>
    );
  }
  if ("error" in result) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className="text-sm text-error-text">
          {result.error}
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setResult(null);
            setAttempt((n) => n + 1);
          }}
        >
          Try again
        </Button>
      </div>
    );
  }

  const { days } = result;
  const day = days.find((d) => d.dayKey === dayKey) ?? days[0];
  const last = days[days.length - 1];
  return (
    <div className="flex flex-col gap-3">
      {day ? (
        <>
          <div role="group" aria-label="Day" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {days.map((option) => {
              const { weekday, date } = formatDayChip(option.times[0], timeZone);
              const isChosen = option.dayKey === day.dayKey;
              return (
                <button
                  key={option.dayKey}
                  type="button"
                  aria-pressed={isChosen}
                  onClick={() => {
                    setDayKey(option.dayKey);
                    onChange(null);
                  }}
                  className={cn(CHOICE, "flex flex-col items-center justify-center py-2", isChosen ? CHOSEN : OPEN)}
                >
                  <span className="text-xs font-normal">{weekday}</span>
                  <span>{date}</span>
                </button>
              );
            })}
          </div>
          <p id={labelId} className="text-xs text-text-secondary">
            Times on {formatFriendlyDate(day.times[0], timeZone)}
          </p>
          <div role="group" aria-labelledby={labelId} className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {day.times.map((time) => {
              const isChosen = value?.getTime() === time.getTime();
              return (
                <button
                  key={time.getTime()}
                  type="button"
                  aria-pressed={isChosen}
                  onClick={() => onChange(time)}
                  className={cn(CHOICE, isChosen ? CHOSEN : OPEN)}
                >
                  {formatTime(time, timeZone)}
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <p className="rounded-[var(--radius-md)] bg-surface-muted p-4 text-sm text-text-secondary">
          {pages.length > 1 ? "No later times are open yet." : "No times are open online right now. Please contact us."}
        </p>
      )}
      <div className="flex justify-between gap-2">
        {pages.length > 1 ? (
          <Button variant="ghost" size="sm" onClick={() => goTo(pages.slice(0, -1))}>
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Earlier days
          </Button>
        ) : (
          <span />
        )}
        {last && (
          <Button variant="ghost" size="sm" onClick={() => goTo([...pages, addDays(last.dayKey, 1)])}>
            Later days
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
      </div>
    </div>
  );
}
