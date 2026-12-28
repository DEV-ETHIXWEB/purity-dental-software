"use client";

import { useState } from "react";
import { useClinicTimeZone } from "@/components/shell/ClinicTimeZone";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { cancelPatientAppointment } from "@/lib/actions/patient-appointments";
import type { PatientVisit } from "@/lib/data/appointments";
import { formatFriendlyDate, formatTime } from "./formatters";

export interface CancelAppointmentModalProps {
  visit: PatientVisit | null;
  onClose: () => void;
  onCancelled: () => void;
}

/** Asks before cancelling an upcoming visit. */
export function CancelAppointmentModal({ visit, onClose, onCancelled }: CancelAppointmentModalProps) {
  const timeZone = useClinicTimeZone();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (saving) return;
    setError(null);
    onClose();
  }

  async function handleConfirm() {
    if (!visit || saving) return;
    setSaving(true);
    setError(null);
    try {
      const result = await cancelPatientAppointment(visit.id);
      if (result.ok) return onCancelled();
      setError(result.error ?? "Couldn't cancel this visit. Please try again.");
    } catch {
      setError("Couldn't cancel this visit. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={visit !== null}
      onClose={close}
      title="Cancel this visit?"
      description={
        visit
          ? `${visit.procedureType} on ${formatFriendlyDate(visit.startTime, timeZone)} at ${formatTime(visit.startTime, timeZone)}`
          : undefined
      }
      className="max-w-md"
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={saving} className="min-h-11">
            Keep visit
          </Button>
          <Button variant="danger" onClick={handleConfirm} disabled={saving} className="min-h-11">
            {saving ? "Cancelling…" : "Cancel visit"}
          </Button>
        </>
      }
    >
      <p className="text-sm text-text-secondary">Your time will be offered to someone else. You can always book again.</p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-error-text">
          {error}
        </p>
      )}
    </Modal>
  );
}
