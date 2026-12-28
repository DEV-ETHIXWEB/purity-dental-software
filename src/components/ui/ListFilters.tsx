"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";

/** Links to this same list with one thing changed. */
function useListHref() {
  const pathname = usePathname();
  const params = useSearchParams();
  return (changes: Record<string, string | null>) => {
    const search = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) search.delete(key);
      else search.set(key, value);
    }
    const query = search.toString();
    return query ? `${pathname}?${query}` : pathname;
  };
}

const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]";

export interface StatusChipsProps {
  label: string;
  options: { value: string; label: string; count: number }[];
  current: string;
}

/** Filters a list by `?status=`. */
export function StatusChips({ label, options, current }: StatusChipsProps) {
  const href = useListHref();
  return (
    <nav aria-label={label} className="flex flex-wrap gap-1">
      {options.map((option) => (
        <Link
          key={option.value}
          href={href({ status: option.value, page: null })}
          scroll={false}
          aria-current={current === option.value ? "true" : undefined}
          className={cn(
            "inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] px-3 py-1.5 text-xs font-medium transition-colors duration-200 ease-out sm:min-h-0",
            FOCUS,
            current === option.value
              ? "bg-surface text-text-primary shadow-card"
              : "text-text-secondary hover:bg-surface-muted hover:text-text-primary",
          )}
        >
          {option.label} ({option.count})
        </Link>
      ))}
    </nav>
  );
}

const STEP =
  "inline-flex h-8 min-h-11 items-center gap-1 rounded-[var(--radius-md)] border border-border px-3 text-sm font-medium text-text-primary sm:min-h-0";

/** Previous and next page links, on `?page=`. Hidden when everything fits on one. */
export function Pager({ page, pageCount }: { page: number; pageCount: number }) {
  const href = useListHref();
  if (pageCount <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3">
      <p className="text-sm text-text-secondary">
        Page {page} of {pageCount}
      </p>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link href={href({ page: String(page - 1) })} className={cn(STEP, FOCUS, "hover:bg-surface-muted")}>
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Previous
          </Link>
        ) : null}
        {page < pageCount ? (
          <Link href={href({ page: String(page + 1) })} className={cn(STEP, FOCUS, "hover:bg-surface-muted")}>
            Next
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        ) : null}
      </div>
    </nav>
  );
}
