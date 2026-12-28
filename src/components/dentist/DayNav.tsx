"use client";

import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { addDays, isDayKey } from "@/lib/practice-hours";

const STEP_CLASSES =
  "inline-flex h-8 min-h-11 w-8 min-w-11 items-center justify-center rounded-[var(--radius-md)] border border-border text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)] sm:min-h-0 sm:min-w-0";

export interface DayNavProps {
  /** The practice day on screen, as "YYYY-MM-DD". */
  dayKey: string;
  /** Today on the practice's calendar. */
  todayKey: string;
}

/** Steps a schedule from day to day. The day lives in the address, so it survives a refresh and can be shared. */
export function DayNav({ dayKey, todayKey }: DayNavProps) {
  const router = useRouter();
  const pathname = usePathname();
  const hrefFor = (key: string) => (key === todayKey ? pathname : `${pathname}?day=${key}`);

  return (
    <div className="flex items-center gap-1.5">
      <Link href={hrefFor(addDays(dayKey, -1))} aria-label="Previous day" className={STEP_CLASSES}>
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      </Link>
      <label className="sr-only" htmlFor="schedule-day">
        Go to a date
      </label>
      <input
        id="schedule-day"
        type="date"
        // Re-made when the day changes some other way, so it never shows an old one.
        key={dayKey}
        defaultValue={dayKey}
        onChange={(e) => {
          if (isDayKey(e.target.value)) router.push(hrefFor(e.target.value));
        }}
        className="h-8 min-h-11 rounded-[var(--radius-md)] border border-border bg-surface px-2 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)] sm:min-h-0"
      />
      <Link href={hrefFor(addDays(dayKey, 1))} aria-label="Next day" className={STEP_CLASSES}>
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </Link>
      <Link
        href={pathname}
        aria-current={dayKey === todayKey ? "date" : undefined}
        className={cn(STEP_CLASSES, "w-auto px-3 text-sm font-medium sm:w-auto", dayKey === todayKey && "bg-surface-sunken text-text-primary")}
      >
        Today
      </Link>
    </div>
  );
}
