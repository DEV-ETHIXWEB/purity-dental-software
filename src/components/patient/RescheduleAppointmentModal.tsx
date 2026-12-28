"use client";

import { useState } from "react";
import { useClinicTimeZone } from "@/components/shell/ClinicTimeZone";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { reschedulePatientAppointment } from "@/lib/actions/patient-appointments";
import type { PatientVisit } from "@/lib/data/appointments";
import { formatFriendlyDate, formatTime } from "./formatters";
import { OpeningPicker } from "./OpeningPicker";

export interface RescheduleAppointmentModalProps {
  visit: PatientVisit | null;
  onClose: () => void;
  onMoved: () => void;
}

/** Moves a visit to another free time with the same clinician. */
export function RescheduleAppointmentModal({ visit, onClose, onMoved }: RescheduleAppointmentModalProps) {
  const timeZone = useClinicTimeZone();
  const [time, setTime] = useState<Date | null>(null);
  const [round, setRound] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (saving) return;
    setTime(null);
    setError(null);
    onClose();
  }

  async function handleConfirm() {
    if (!visit || !time || saving) return;
    setSaving(true);
    setError(null);
    try {
      const result = await reschedulePatientAppointment({
        appointmentId: visit.id,
        startTime: time.toISOString(),
      });
      setTime(null);
      if (result.ok) return onMoved();
      setError(result.error ?? "Couldn't move this visit. Please try again.");
      setRound((n) => n + 1);
    } catch {
      setError("Couldn't move this visit. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={visit !== null}
      onClose={close}
      title="Move this visit"
      description={
        visit
          ? `Now ${formatFriendlyDate(visit.startTime, timeZone)} at ${formatTime(visit.startTime, timeZone)} with ${visit.provider.name}`
          : undefined
      }
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={saving} className="min-h-11">
            Keep this time
          </Button>
          <Button onClick={handleConfirm} disabled={!time || saving} className="min-h-11">
            {saving ? "Moving…" : "Move visit"}
          </Button>
        </>
      }
    >
      {visit && (
        <div className="flex flex-col gap-3">
          {error && (
            <p role="alert" className="text-sm text-error-text">
              {error}
            </p>
          )}
          <OpeningPicker
            key={`${visit.id} ${round}`}
            search={{ appointmentId: visit.id }}
            value={time}
            onChange={setTime}
          />
        </div>
      )}
    </Modal>
  );
}
