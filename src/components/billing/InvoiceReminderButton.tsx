"use client";

import { useState } from "react";
import { Check, Send } from "lucide-react";
import { useCan } from "@/components/auth/Permissions";
import { Button } from "@/components/ui/Button";
import { sendInvoiceReminder } from "@/lib/actions/send-invoice-reminder";
import { invoiceNumber } from "@/lib/billing-format";
import type { InvoiceRow } from "@/lib/data/billing";

export interface InvoiceReminderButtonProps {
  invoice: Pick<InvoiceRow, "id" | "invoiceSeq">;
  /** Icon only, for list rows. */
  compact?: boolean;
  onError: (message: string | null) => void;
}

/** Reminds the patient about an unpaid invoice. The server decides how it reaches them. */
export function InvoiceReminderButton({ invoice, compact = false, onError }: InvoiceReminderButtonProps) {
  const can = useCan();
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  if (!can("messaging.reply")) return null;

  async function handleClick() {
    setStatus("sending");
    onError(null);
    const result = await sendInvoiceReminder(invoice.id).catch(() => ({
      ok: false,
      error: "Couldn't send that reminder. Please try again.",
    }));
    setStatus(result.ok ? "sent" : "idle");
    if (!result.ok) onError(result.error ?? "Couldn't send that reminder. Please try again.");
  }

  const Icon = status === "sent" ? Check : Send;
  const label = status === "sending" ? "Sending…" : status === "sent" ? "Reminder sent" : "Send reminder";
  return (
    <Button
      variant={compact ? "ghost" : "outline"}
      size={compact ? "icon" : "sm"}
      onClick={handleClick}
      disabled={status !== "idle"}
      aria-label={compact ? `${label} for ${invoiceNumber(invoice)}` : undefined}
      title={compact ? label : undefined}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      {!compact && label}
    </Button>
  );
}
