"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { InvoiceStatusBadge } from "@/components/dentist/InvoiceStatusBadge";
import { useClinicTimeZone } from "@/components/shell/ClinicTimeZone";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { searchInvoices } from "@/lib/actions/search-invoices";
import { formatCentsAsCurrency, invoiceNumber } from "@/lib/billing-format";
import { cn } from "@/lib/cn";
import { formatClinicDateShort } from "@/lib/datetime";
import { noInvoicesText, statusOptions } from "@/lib/invoice-filters";
import { patientFullName } from "@/lib/patient-format";
import type { InvoicePage } from "@/lib/data/billing";

const TYPING_PAUSE_MS = 250;
const START = { q: "", status: "ALL", page: 1 };

export interface InvoicesListPanelProps {
  /** The first page, already loaded. */
  initial: InvoicePage;
  /** The "New invoice" button. */
  action: ReactNode;
}

/**
 * The list beside an open invoice. It stays put while the invoice changes, so
 * its search lives here rather than in the address, and the server still does
 * the searching.
 */
export function InvoicesListPanel({ initial, action }: InvoicesListPanelProps) {
  const timeZone = useClinicTimeZone();
  const pathname = usePathname();
  const [filters, setFilters] = useState(START);
  const [found, setFound] = useState<InvoicePage | null>(null);
  const [failed, setFailed] = useState(false);
  const typing = useRef(false);
  const isFiltered = filters.q.trim() !== "" || filters.status !== "ALL" || filters.page > 1;

  // `initial` is new after every refresh, so a filtered list picks up a payment just recorded too.
  useEffect(() => {
    if (!isFiltered) return;
    let stale = false;
    const timer = window.setTimeout(
      async () => {
        try {
          const result = await searchInvoices(filters);
          if (stale) return;
          setFound(result);
          setFailed(result === null);
        } catch {
          if (!stale) setFailed(true);
        }
      },
      typing.current ? TYPING_PAUSE_MS : 0,
    );
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [filters, isFiltered, initial]);

  function change(changes: Partial<typeof START>) {
    typing.current = changes.q !== undefined;
    setFilters((current) => ({ ...current, page: 1, ...changes }));
  }

  const list = isFiltered ? (found ?? initial) : initial;
  const { invoices, counts, page, pageCount } = list;

  return (
    <div className="flex h-full flex-col gap-4 p-4">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text-primary">All invoices</h2>
        {action}
      </div>

      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary"
          aria-hidden="true"
        />
        <Input
          label="Search invoices"
          wrapperClassName="gap-0 [&>label]:sr-only"
          className="w-full pl-9"
          placeholder="Patient or invoice number…"
          value={filters.q}
          onChange={(e) => change({ q: e.target.value })}
        />
      </div>

      <div role="group" aria-label="Filter invoices by status" className="flex flex-wrap gap-1">
        {statusOptions(counts).map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={filters.status === option.value}
            onClick={() => change({ status: option.value })}
            className={cn(
              "min-h-11 rounded-[var(--radius-md)] px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)] sm:min-h-0",
              filters.status === option.value
                ? "bg-surface-sunken text-text-primary"
                : "text-text-secondary hover:bg-surface-muted hover:text-text-primary",
            )}
          >
            {option.label} ({option.count})
          </button>
        ))}
      </div>

      <ul className="max-h-96 flex-1 divide-y divide-border overflow-y-auto md:max-h-none">
        {invoices.map((invoice) => {
          const isActive = pathname === `/billing/invoices/${invoice.id}`;
          const name = patientFullName(invoice.patient);
          return (
            <li key={invoice.id}>
              <Link
                href={`/billing/invoices/${invoice.id}`}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-[var(--radius-md)] px-2 py-3 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]",
                  isActive ? "bg-surface-sunken" : "hover:bg-surface-muted",
                )}
              >
                <Avatar name={name} src={invoice.patient.photoUrl} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-text-primary">{name}</span>
                  <span className="block truncate text-xs text-text-secondary">
                    {invoiceNumber(invoice)} · {formatClinicDateShort(invoice.issuedAt, timeZone)}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className="text-sm font-medium tabular-nums text-text-primary">
                    {formatCentsAsCurrency(invoice.totalCents)}
                  </span>
                  <InvoiceStatusBadge status={invoice.status} />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p
        aria-live="polite"
        className={invoices.length === 0 || failed ? "py-6 text-center text-sm text-text-secondary" : "sr-only"}
      >
        {failed
          ? "Couldn't search the invoices. Please try again."
          : invoices.length === 0
            ? noInvoicesText(list.status, list.query)
            : `${counts[list.status]} ${counts[list.status] === 1 ? "invoice" : "invoices"}`}
      </p>

      {pageCount > 1 && (
        <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
          <p className="text-xs text-text-secondary">
            Page {page} of {pageCount}
          </p>
          <div className="flex gap-1">
            <Button
              size="icon"
              variant="ghost"
              aria-label="Previous page"
              disabled={page <= 1}
              onClick={() => change({ page: page - 1 })}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Next page"
              disabled={page >= pageCount}
              onClick={() => change({ page: page + 1 })}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
