import { formatCentsAsCurrency } from "@/lib/billing-format";
import type { InvoiceTotals as Totals } from "@/lib/invoice-rules";

/** How an invoice adds up, laid out the same on the forms, the invoice and the patient's bill. */
export function InvoiceTotals({ totals, totalLabel }: { totals: Totals; totalLabel: string }) {
  const { subtotalCents, insuranceAdjustmentCents, taxCents, totalCents } = totals;
  const isAdjusted = insuranceAdjustmentCents > 0 || taxCents > 0;
  return (
    <dl className="flex flex-col gap-2 text-sm">
      {isAdjusted && <Line label="Subtotal" value={formatCentsAsCurrency(subtotalCents)} />}
      {insuranceAdjustmentCents > 0 && (
        <Line label="Insurance covers" value={`-${formatCentsAsCurrency(insuranceAdjustmentCents)}`} />
      )}
      {taxCents > 0 && <Line label="Tax" value={formatCentsAsCurrency(taxCents)} />}
      <div className="flex justify-between gap-3 text-base font-semibold text-text-primary">
        <dt>{totalLabel}</dt>
        <dd className="tabular-nums">{formatCentsAsCurrency(totalCents)}</dd>
      </div>
    </dl>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-text-secondary">{label}</dt>
      <dd className="tabular-nums text-text-primary">{value}</dd>
    </div>
  );
}
