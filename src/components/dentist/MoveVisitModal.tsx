"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useClinicTimeZone } from "@/components/shell/ClinicTimeZone";
import { moveAppointment } from "@/lib/actions/move-appointment";
import { clinicDayKey, clinicParts, formatClinicDate, formatClinicTime } from "@/lib/datetime";
import { patientFullName } from "@/lib/patient-format";
import { instantOnDay, isDayKey, parseTime, toTimeField } from "@/lib/practice-hours";
import type { AppointmentWithPatient } from "@/lib/data/appointments";
import type { Provider } from "@/lib/provider";
import { attempt } from "@/lib/attempt";

const FIELD_CLASSES =
  "h-10 w-full rounded-[var(--radius-md)] border border-border bg-surface px-2.5 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]";

export interface MoveVisitModalProps {
  appointment: AppointmentWithPatient;
  /** Clinicians it can be given to. Pass one to leave the choice out. */
  providers: Provider[];
  onClose: () => void;
  onMoved: (text: string) => void;
}

/** Moves a visit to any day, time or clinician. Mount it per visit, so the fields start from that visit. */
export function MoveVisitModal({ appointment, providers, onClose, onMoved }: MoveVisitModalProps) {
  const router = useRouter();
  const timeZone = useClinicTimeZone();
  const ids = useId();
  const start = clinicParts(appointment.startTime, timeZone);
  const [date, setDate] = useState(clinicDayKey(appointment.startTime, timeZone));
  const [time, setTime] = useState(toTimeField(start.hour * 60 + start.minute));
  const [providerId, setProviderId] = useState(appointment.providerId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleMove() {
    if (busy) return;
    const minutes = parseTime(time);
    if (!isDayKey(date) || minutes === null) return setError("Choose a valid date and time.");
    setBusy(true);
    setError(null);
    const startTime = instantOnDay(date, minutes, timeZone);
    const result = await attempt(moveAppointment({
      appointmentId: appointment.id,
      startTime: startTime.toISOString(),
      providerId: providerId === appointment.providerId ? undefined : providerId,
    }));
    setBusy(false);
    if (!result.ok) return setError(result.error ?? "Couldn't move this visit.");
    onMoved(
      `${patientFullName(appointment.patient)} moved to ${formatClinicDate(startTime, timeZone)} at ${formatClinicTime(startTime, timeZone)}.`,
    );
    router.refresh();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Move visit"
      description={`${patientFullName(appointment.patient)}, now ${formatClinicDate(appointment.startTime, timeZone)} at ${formatClinicTime(appointment.startTime, timeZone)}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Keep as it is
          </Button>
          <Button onClick={handleMove} disabled={busy}>
            {busy ? "Moving…" : "Move visit"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-date`} className="text-sm font-medium text-text-primary">
              Date
            </label>
            <input id={`${ids}-date`} type="date" value={date} onChange={(e) => setDate(e.target.value)} className={FIELD_CLASSES} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-time`} className="text-sm font-medium text-text-primary">
              Time
            </label>
            <input id={`${ids}-time`} type="time" step={900} value={time} onChange={(e) => setTime(e.target.value)} className={FIELD_CLASSES} />
          </div>
        </div>
        {providers.length > 1 && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-provider`} className="text-sm font-medium text-text-primary">
              With
            </label>
            <select id={`${ids}-provider`} value={providerId} onChange={(e) => setProviderId(e.target.value)} className={FIELD_CLASSES}>
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-error-text">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
