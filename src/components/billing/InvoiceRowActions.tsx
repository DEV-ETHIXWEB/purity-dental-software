"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { useCan } from "@/components/auth/Permissions";
import { InvoiceReminderButton } from "@/components/billing/InvoiceReminderButton";
import { MarkPaidModal } from "@/components/billing/MarkPaidModal";
import { Button } from "@/components/ui/Button";
import { invoiceNumber } from "@/lib/billing-format";
import type { InvoiceRow } from "@/lib/data/billing";

/** Take a payment or send a reminder without opening the invoice. */
export function InvoiceRowActions({
  invoice,
}: {
  invoice: Pick<InvoiceRow, "id" | "invoiceSeq" | "status" | "totalCents">;
}) {
  const can = useCan();
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (invoice.status !== "PENDING" && invoice.status !== "OVERDUE") return null;

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-1">
        {can("billing.recordPayment") && (
          <Button
            size="icon"
            variant="ghost"
            aria-label={`Mark ${invoiceNumber(invoice)} as paid`}
            title="Mark as paid"
            onClick={() => setPaying(true)}
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
        <InvoiceReminderButton invoice={invoice} compact onError={setError} />
      </div>
      {error && (
        <p role="alert" className="max-w-56 whitespace-normal text-right text-xs text-error-text">
          {error}
        </p>
      )}
      <MarkPaidModal invoice={paying ? invoice : null} onClose={() => setPaying(false)} />
    </div>
  );
}
