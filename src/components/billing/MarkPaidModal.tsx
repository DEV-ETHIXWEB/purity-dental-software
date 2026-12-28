"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { markInvoicePaid } from "@/lib/actions/settle-invoice";
import { formatCentsAsCurrency, invoiceNumber } from "@/lib/billing-format";
import { PAYMENT_METHODS, type RecordablePaymentMethod } from "@/lib/invoice-rules";
import type { InvoiceRow } from "@/lib/data/billing";

export type InvoiceToPay = Pick<InvoiceRow, "id" | "invoiceSeq" | "totalCents">;

/** Records a payment the practice took, and how it was made. */
export function MarkPaidModal({ invoice, onClose }: { invoice: InvoiceToPay | null; onClose: () => void }) {
  const router = useRouter();
  const groupId = useId();
  const [method, setMethod] = useState<RecordablePaymentMethod | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (saving) return;
    setMethod(null);
    setError(null);
    onClose();
  }

  async function handleSave() {
    if (!invoice || saving) return;
    if (!method) return setError("Choose how it was paid.");
    setSaving(true);
    setError(null);
    try {
      const result = await markInvoicePaid(invoice.id, method);
      if (!result.ok) return setError(result.error ?? "Couldn't record this payment. Please try again.");
      setMethod(null);
      onClose();
      router.refresh();
    } catch {
      setError("Couldn't record this payment. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={invoice !== null}
      onClose={close}
      title="Record a payment"
      description={
        invoice ? `${invoiceNumber(invoice)}, ${formatCentsAsCurrency(invoice.totalCents)} in full` : undefined
      }
      className="max-w-md"
      footer={
        <>
          <Button variant="outline" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? "Saving…" : "Mark as paid"}
          </Button>
        </>
      }
    >
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-text-primary">How was it paid?</legend>
        <div className="grid grid-cols-2 gap-2">
          {PAYMENT_METHODS.map((option) => (
            <label
              key={option.value}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border border-border px-3 text-sm text-text-primary hover:bg-surface-muted has-checked:border-[var(--color-brand-blue)] has-checked:bg-info-bg"
            >
              <input
                type="radio"
                name={groupId}
                checked={method === option.value}
                onChange={() => {
                  setMethod(option.value);
                  setError(null);
                }}
                className="h-4 w-4 accent-[var(--color-brand-blue-text)]"
              />
              {option.label}
            </label>
          ))}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="mt-3 text-sm text-error-text">
          {error}
        </p>
      )}
    </Modal>
  );
}
