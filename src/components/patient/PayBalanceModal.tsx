"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ContactButtons, type PracticeContact } from "@/components/patient/ContactButtons";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { startInvoicePayment } from "@/lib/actions/start-payment";
import { formatCentsAsCurrency, invoiceNumber } from "@/lib/billing-format";
import type { PatientInvoice } from "@/lib/data/billing";

export interface PayBalanceModalProps {
  invoice: PatientInvoice | null;
  /** Whether the practice takes payments online. */
  canPayOnline: boolean;
  contact: PracticeContact;
  onClose: () => void;
}

/** Pays an invoice on Stripe's page, or says how to pay where the practice doesn't take payments online. */
export function PayBalanceModal({ invoice, canPayOnline, contact, onClose }: PayBalanceModalProps) {
  const router = useRouter();
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (opening) return;
    setError(null);
    onClose();
  }

  async function handlePay() {
    if (!invoice || opening) return;
    setOpening(true);
    setError(null);
    try {
      const result = await startInvoicePayment(invoice.id);
      if (result.ok && result.url) {
        // Stays "opening" until the browser has left for the payment page.
        window.location.assign(result.url);
        return;
      }
      setOpening(false);
      if (result.alreadyPaid) {
        onClose();
        router.refresh();
        return;
      }
      setError(result.error ?? "Couldn't open the payment page. Please try again.");
    } catch {
      setOpening(false);
      setError("Couldn't open the payment page. Please try again.");
    }
  }

  return (
    <Modal
      open={invoice !== null}
      onClose={close}
      title={canPayOnline ? "Pay this bill" : "How to pay this bill"}
      description={invoice ? `${invoiceNumber(invoice)}, ${formatCentsAsCurrency(invoice.totalCents)}` : undefined}
      className="max-w-md"
      footer={
        <>
          <Button variant="outline" onClick={close} disabled={opening} className="min-h-11">
            Close
          </Button>
          {canPayOnline && invoice && (
            <Button onClick={handlePay} disabled={opening} className="min-h-11">
              {opening ? "Opening…" : `Pay ${formatCentsAsCurrency(invoice.totalCents)}`}
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-text-secondary">
          {canPayOnline
            ? "You'll go to a secure payment page by Stripe and come back here afterwards. We never see your card number."
            : "You can pay at the practice. If you'd like to pay another way, get in touch and we'll help."}
        </p>
        {!canPayOnline && <ContactButtons {...contact} />}
        {error && (
          <p role="alert" className="text-sm text-error-text">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
