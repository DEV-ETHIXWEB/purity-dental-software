"use client";

import { useState } from "react";
import { BellRing } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { CheckmarkIcon } from "@/components/ui/icons/purity-raster-icons";
import { sendRecallReminder } from "@/lib/actions/send-recall-reminder";
import { patientFullName, type PatientSummary } from "@/lib/patient-format";

export interface RecallAlertModalProps {
  open: boolean;
  onClose: () => void;
  patient: PatientSummary;
  /** Called once the patient has really been reminded, now or earlier this week. */
  onSent?: () => void;
}

/**
 * Confirms and sends a recall reminder. The server decides how it can reach
 * them, or says to call when it can't, so only its answer counts as sent.
 */
export function RecallAlertModal({ open, onClose, patient, onSent }: RecallAlertModalProps) {
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = patientFullName(patient);

  async function handleSend() {
    if (sending) return;
    setSending(true);
    setError(null);
    try {
      const result = await sendRecallReminder(patient.id);
      if (result.ok) setSent(true);
      else setError(result.error ?? "Couldn't send that reminder. Please try again.");
      if (result.ok || result.alreadySent) onSent?.();
    } catch {
      setError("Couldn't send that reminder. Please try again.");
    } finally {
      setSending(false);
    }
  }

  function handleClose() {
    if (sending) return;
    onClose();
    setSent(false);
    setError(null);
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Send recall reminder"
      description={sent ? undefined : `Remind ${name} that they're due for a visit.`}
      footer={
        sent ? (
          <Button onClick={handleClose}>Done</Button>
        ) : (
          <>
            <Button variant="outline" onClick={handleClose} disabled={sending}>
              Cancel
            </Button>
            <Button onClick={handleSend} disabled={sending}>
              {sending ? "Sending…" : "Send reminder"}
            </Button>
          </>
        )
      }
    >
      {sent ? (
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-success-bg text-success-text">
            <CheckmarkIcon className="h-6 w-6" aria-hidden="true" />
          </div>
          <p role="status" className="text-sm font-medium text-text-primary">
            Reminder sent to {name}.
          </p>
        </div>
      ) : (
        <>
          <div className="flex items-start gap-3 rounded-[var(--radius-md)] bg-surface-muted p-3 text-sm text-text-secondary">
            <BellRing className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>It goes to their Purity messages, or by email if they don&apos;t have a login.</p>
          </div>
          {error && (
            <p role="alert" className="mt-3 text-sm text-error-text">
              {error}
            </p>
          )}
        </>
      )}
    </Modal>
  );
}
