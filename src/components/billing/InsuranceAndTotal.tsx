"use client";

import { InvoiceTotals } from "@/components/billing/InvoiceTotals";
import { Input } from "@/components/ui/Input";
import { invoiceTotals, parseMoney } from "@/lib/invoice-rules";

export interface InsuranceAndTotalProps {
  subtotalCents: number;
  /** Dollars, as typed. */
  insurance: string;
  onInsuranceChange: (value: string) => void;
  taxRateBps: number;
}

/** What insurance pays, and what that leaves the patient owing. */
export function InsuranceAndTotal({
  subtotalCents,
  insurance,
  onInsuranceChange,
  taxRateBps,
}: InsuranceAndTotalProps) {
  // Never shown as covering more than the bill; the form refuses that when it's sent.
  const covered = Math.min(insuranceCents(insurance) ?? 0, subtotalCents);
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:items-start">
      <Input
        label="Insurance covers"
        hint="Leave blank if the patient pays it all."
        inputMode="decimal"
        placeholder="0.00"
        value={insurance}
        onChange={(e) => onInsuranceChange(e.target.value)}
      />
      <div className="rounded-[var(--radius-md)] bg-surface-muted p-3">
        <InvoiceTotals totals={invoiceTotals(subtotalCents, covered, taxRateBps)} totalLabel="Patient pays" />
      </div>
    </div>
  );
}

/** Blank means none. Null means it isn't an amount of money. */
export function insuranceCents(typed: string): number | null {
  return typed.trim() === "" ? 0 : parseMoney(typed);
}
