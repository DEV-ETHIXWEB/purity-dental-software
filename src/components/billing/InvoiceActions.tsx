"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Download } from "lucide-react";
import { useCan } from "@/components/auth/Permissions";
import { InvoiceReminderButton } from "@/components/billing/InvoiceReminderButton";
import { MarkPaidModal } from "@/components/billing/MarkPaidModal";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { undoInvoicePayment, voidInvoice, type InvoiceActionResult } from "@/lib/actions/settle-invoice";
import { invoiceNumber } from "@/lib/billing-format";
import type { InvoiceWithDetails } from "@/lib/data/billing";

type Correction = "void" | "undo";

const CORRECTIONS: Record<
  Correction,
  { title: string; text: string; confirm: string; run: (id: string) => Promise<InvoiceActionResult> }
> = {
  void: {
    title: "Void this invoice?",
    text: "It stays on file marked void, and the patient no longer owes it.",
    confirm: "Void invoice",
    run: voidInvoice,
  },
  undo: {
    title: "Undo this payment?",
    text: "The invoice goes back to unpaid and is added to what the patient owes. Use this only if it was recorded by mistake.",
    confirm: "Undo payment",
    run: undoInvoicePayment,
  },
};

/** Everything staff can do to one invoice, each button shown only to people allowed to use it. */
export function InvoiceActions({
  invoice,
}: {
  invoice: Pick<InvoiceWithDetails, "id" | "invoiceSeq" | "status" | "totalCents" | "onlinePaymentId">;
}) {
  const router = useRouter();
  const can = useCan();
  const [paying, setPaying] = useState(false);
  const [correction, setCorrection] = useState<Correction | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isUnpaid = invoice.status === "PENDING" || invoice.status === "OVERDUE";
  // Money that came in online is returned through Stripe, not by undoing it here.
  const canUndo =
    invoice.status === "PAID" &&
    !invoice.onlinePaymentId &&
    invoice.totalCents > 0 &&
    can("billing.recordPayment");

  async function handleCorrection() {
    if (!correction || saving) return;
    setSaving(true);
    const result = await CORRECTIONS[correction].run(invoice.id).catch(() => ({
      ok: false,
      error: "That didn't go through. Please try again.",
    }));
    setSaving(false);
    setCorrection(null);
    setError(result.ok ? null : (result.error ?? "That didn't go through. Please try again."));
    router.refresh();
  }

  const asking = correction ? CORRECTIONS[correction] : null;
  return (
    <div className="flex min-w-0 flex-col gap-2 @xl:items-end">
      <div className="flex flex-wrap gap-2 @xl:justify-end">
        {isUnpaid && can("billing.recordPayment") && (
          <Button size="sm" onClick={() => setPaying(true)}>
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            Mark as paid
          </Button>
        )}
        {isUnpaid && <InvoiceReminderButton invoice={invoice} onError={setError} />}
        <a
          href={`/api/invoices/${invoice.id}/pdf`}
          className="inline-flex h-8 min-h-11 items-center gap-1.5 rounded-[var(--radius-lg)] border border-border px-3 text-sm font-medium text-text-primary transition-colors hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)] sm:min-h-0"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Download PDF
        </a>
        {isUnpaid && can("billing.manage") && (
          <Button variant="ghost" size="sm" onClick={() => setCorrection("void")}>
            Void
          </Button>
        )}
        {canUndo && (
          <Button variant="ghost" size="sm" onClick={() => setCorrection("undo")}>
            Undo payment
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="max-w-sm text-sm text-error-text @xl:text-right">
          {error}
        </p>
      )}

      <MarkPaidModal invoice={paying ? invoice : null} onClose={() => setPaying(false)} />
      <Modal
        open={asking !== null}
        onClose={() => !saving && setCorrection(null)}
        title={asking?.title ?? ""}
        description={invoiceNumber(invoice)}
        className="max-w-md"
        footer={
          <>
            <Button variant="outline" onClick={() => setCorrection(null)} disabled={saving}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleCorrection} disabled={saving}>
              {saving ? "Saving…" : asking?.confirm}
            </Button>
          </>
        }
      >
        <p className="text-sm text-text-secondary">{asking?.text}</p>
      </Modal>
    </div>
  );
}
