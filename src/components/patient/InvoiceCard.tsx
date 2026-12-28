"use client";

import type { ReactNode } from "react";
import { Receipt } from "lucide-react";
import { InvoiceTotals } from "@/components/billing/InvoiceTotals";
import { useClinicTimeZone } from "@/components/shell/ClinicTimeZone";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { formatCentsAsCurrency, invoiceNumber } from "@/lib/billing-format";
import type { PatientInvoice } from "@/lib/data/billing";
import { subtotalOf } from "@/lib/invoice-rules";
import { formatShortDate } from "./formatters";

/** One unpaid bill: what it's for, how it adds up and when it's due. */
export function InvoiceCard({ invoice, action }: { invoice: PatientInvoice; action?: ReactNode }) {
  const timeZone = useClinicTimeZone();
  const isOverdue = invoice.status === "OVERDUE";
  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-[var(--color-brand-blue-text)]">
            <Receipt className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-text-primary">{invoiceNumber(invoice)}</h3>
            <p className="text-xs text-text-secondary">Due {formatShortDate(invoice.dueAt, timeZone)}</p>
          </div>
        </div>
        <Badge tone={isOverdue ? "error" : "warning"}>{isOverdue ? "Past due" : "Payment due"}</Badge>
      </div>

      <ul className="flex flex-col gap-1 text-sm text-text-secondary">
        {invoice.lineItems.map((item) => (
          <li key={item.id} className="flex justify-between gap-3">
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {item.description}
              {item.quantity > 1 && ` × ${item.quantity}`}
            </span>
            <span className="shrink-0 tabular-nums text-text-primary">
              {formatCentsAsCurrency(item.unitPriceCents * item.quantity)}
            </span>
          </li>
        ))}
      </ul>

      <div className="border-t border-border pt-3">
        <InvoiceTotals
          totals={{ ...invoice, subtotalCents: subtotalOf(invoice.lineItems) }}
          totalLabel="You owe"
        />
      </div>
      {action && <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">{action}</div>}
    </Card>
  );
}
