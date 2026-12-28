"use client";

import { useState } from "react";
import { BellRing, Phone } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { CheckmarkIcon } from "@/components/ui/icons/purity-raster-icons";
import { sendRecallReminder } from "@/lib/actions/send-recall-reminder";
import { patientFullName } from "@/lib/patient-format";
import type { Patient } from "@/generated/prisma/client";

export interface RecallAlertModalProps {
  open: boolean;
  onClose: () => void;
  patient: Patient;
  /** Called once the patient has really been messaged, now or earlier this week. */
  onSent?: () => void;
}

/**
 * Confirms and sends a recall reminder to an overdue patient, through the
 * same `sendRecallReminder` action as the dashboard's Follow-ups card.
 *
 * The reminder is a message in the patient's Purity inbox and nothing else —
 * there is no SMS or email pipeline — so the wording says exactly that, and a
 * patient with no login is a phone call instead. Only the server's answer
 * moves this to "sent".
 */
export function RecallAlertModal({ open, onClose, patient, onSent }: RecallAlertModalProps) {
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = patientFullName(patient);
  const hasLogin = patient.userId !== null;

  async function handleSend() {
    if (sending) return;
    setSending(true);
    setError(null);
    const result = await sendRecallReminder(patient.id);
    setSending(false);
    if (result.ok) setSent(true);
    else setError(result.error ?? "Couldn't send that reminder. Please try again.");
    if (result.ok || result.alreadySent) onSent?.();
  }

  function handleClose() {
    if (sending) return;
    onClose();
    // Reset after the close animation-less unmount so the next open starts fresh.
    window.setTimeout(() => {
      setSent(false);
      setError(null);
    }, 0);
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Send Recall Alert"
      description={sent || !hasLogin ? undefined : `Remind ${name} about their overdue recall visit.`}
      footer={
        sent || !hasLogin ? (
          <Button onClick={handleClose}>{sent ? "Done" : "Close"}</Button>
        ) : (
          <>
            <Button variant="outline" onClick={handleClose} disabled={sending}>
              Cancel
            </Button>
            <Button onClick={handleSend} disabled={sending}>
              {sending ? "Sending…" : "Send Alert"}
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
            Message sent to {name}&apos;s Purity inbox.
          </p>
        </div>
      ) : hasLogin ? (
        <>
          <div className="flex items-start gap-3 rounded-[var(--radius-md)] bg-surface-muted p-3 text-sm text-text-secondary">
            <BellRing className="h-4 w-4 shrink-0 text-text-secondary" aria-hidden="true" />
            <p>
              This goes to their Purity inbox, and they see it when they next sign in. It
              isn&apos;t sent as a text or email.
            </p>
          </div>
          {error && (
            <p role="alert" className="mt-3 text-sm text-error-text">
              {error}
            </p>
          )}
        </>
      ) : (
        <div className="flex items-start gap-3 rounded-[var(--radius-md)] bg-warning-bg p-3 text-sm text-warning-text">
          <Phone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            {name} has no Purity login, so a message wouldn&apos;t reach them. Please call{" "}
            {patient.phone ? (
              <a href={`tel:${patient.phone.replace(/[^\d+]/g, "")}`} className="font-medium underline">
                {patient.phone}
              </a>
            ) : (
              "them"
            )}{" "}
            instead.
          </p>
        </div>
      )}
    </Modal>
  );
}
