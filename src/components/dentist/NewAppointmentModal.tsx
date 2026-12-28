"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useCan } from "@/components/auth/Permissions";
import { useClinicTimeZone } from "@/components/shell/ClinicTimeZone";
import { bookAppointment } from "@/lib/actions/book-appointment";
import {
  DURATION_CHOICES,
  PROCEDURE_OPTIONS,
  minutesForProcedure,
} from "@/lib/appointment-options";
import { PatientPicker } from "@/components/dentist/PatientPicker";
import { VISIT_NOTES_MAX } from "@/lib/booking";
import { instantOnDay, isDayKey, parseTime } from "@/lib/practice-hours";
import { formatClinicDate, formatClinicTime } from "@/lib/datetime";
import { patientFullName } from "@/lib/patient-format";
import type { PatientOption } from "@/lib/data/patients";
import type { WaitlistEntryWithPatient } from "@/lib/data/waitlist";
import type { Provider } from "@/lib/provider";
import { attempt } from "@/lib/attempt";

const FIELD_CLASSES =
  "h-10 w-full rounded-[var(--radius-md)] border border-border bg-surface px-2.5 text-sm text-text-primary placeholder:text-text-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]";

export interface NewAppointmentModalProps {
  open: boolean;
  onClose: () => void;
  /** Clinicians this portal may book into. A single-entry list renders as fixed text. */
  providers: Provider[];
  /** Pre-selected provider — the signed-in clinician on their own schedule. */
  defaultProviderId?: string;
  /** Practice-local day the board is showing, as "YYYY-MM-DD". */
  defaultDate: string;
  /** Practice-local start time as "HH:MM", e.g. from a clicked empty slot. */
  defaultTime?: string;
  /** Someone to book from the waitlist, with what they are waiting for. */
  waiting?: WaitlistEntryWithPatient | null;
  /** Called once the visit is saved, with a line saying so. */
  onBooked?: (text: string) => void;
}

/**
 * Staff-side booking. Backs the "New Appointment" / "Book Appointment" buttons
 * in all three staff portals, which until now only linked to a read-only day
 * board — see `lib/actions/book-appointment.ts`.
 */
export function NewAppointmentModal({
  open,
  onClose,
  providers,
  defaultProviderId,
  defaultDate,
  defaultTime = "09:00",
  waiting = null,
  onBooked,
}: NewAppointmentModalProps) {
  const can = useCan();
  const router = useRouter();
  const timeZone = useClinicTimeZone();
  const ids = useId();

  const [patient, setPatient] = useState<PatientOption | null>(null);
  const [providerId, setProviderId] = useState(defaultProviderId ?? providers[0]?.id ?? "");
  const [procedureType, setProcedureType] = useState<string>(PROCEDURE_OPTIONS[0].value);
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState(defaultTime);
  const [minutes, setMinutes] = useState(String(PROCEDURE_OPTIONS[0].minutes));
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /*
   * Reopening from a different slot should offer that slot, not whatever was
   * left in the fields last time. Adjusted during render on the open→closed
   * edge (React's documented pattern for deriving state from a prop change,
   * the same one `ui/Modal` uses) rather than in an effect, which would cost
   * an extra render and flash the stale values first.
   */
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDate(defaultDate);
      setTime(defaultTime);
      setNotes("");
      setError(null);
      setPatient(waiting ? { ...waiting.patient, name: patientFullName(waiting.patient) } : null);
      if (defaultProviderId) setProviderId(defaultProviderId);
      if (waiting) handleProcedureChange(waiting.requestedProcedure);
    }
  }

  function handleProcedureChange(value: string) {
    setProcedureType(value);
    setMinutes(String(minutesForProcedure(value)));
  }

  async function handleSubmit() {
    if (busy) return;
    setError(null);

    if (!patient) return setError("Choose a patient.");
    if (!providerId) return setError("Choose a provider.");

    const startMinutes = parseTime(time);
    if (!isDayKey(date) || startMinutes === null) return setError("Choose a valid date and time.");
    const startTime = instantOnDay(date, startMinutes, timeZone);

    setBusy(true);
    const result = await attempt(bookAppointment({
      patientId: patient.id,
      providerId,
      startTime: startTime.toISOString(),
      durationMinutes: Number(minutes),
      procedureType,
      notes,
      waitlistEntryId: waiting?.id,
    }));
    setBusy(false);

    if (!result.ok) {
      setError(result.error ?? "Couldn't book this appointment.");
      return;
    }

    onBooked?.(
      `${patient.name} booked for ${formatClinicDate(startTime, timeZone)} at ${formatClinicTime(startTime, timeZone)}.`,
    );
    onClose();
    router.refresh();
  }

  const soleProvider = providers.length === 1 ? providers[0] : null;

  /*
   * Belt and braces behind both schedule boards, which already hide their
   * triggers: the modal writes through `bookAppointment`, which requires
   * `schedule.manage`, so a stray `open` must not render a form whose
   * submit can only be refused.
   */
  if (!can("schedule.manage")) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New appointment"
      description="Book a visit into the practice schedule."
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={busy}>
            {busy ? "Booking…" : "Book appointment"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <PatientPicker value={patient} onChange={setPatient} />

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${ids}-provider`} className="text-sm font-medium text-text-primary">
            Provider
          </label>
          {soleProvider ? (
            <p
              id={`${ids}-provider`}
              className="flex h-10 items-center rounded-[var(--radius-md)] border border-border bg-surface-muted px-2.5 text-sm text-text-secondary"
            >
              {soleProvider.name}
            </p>
          ) : (
            <select
              id={`${ids}-provider`}
              className={FIELD_CLASSES}
              value={providerId}
              onChange={(e) => setProviderId(e.target.value)}
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${ids}-procedure`} className="text-sm font-medium text-text-primary">
            What&apos;s the visit for?
          </label>
          <select
            id={`${ids}-procedure`}
            className={FIELD_CLASSES}
            value={procedureType}
            onChange={(e) => handleProcedureChange(e.target.value)}
          >
            {PROCEDURE_OPTIONS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.value}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-date`} className="text-sm font-medium text-text-primary">
              Date
            </label>
            <input
              id={`${ids}-date`}
              type="date"
              className={FIELD_CLASSES}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-time`} className="text-sm font-medium text-text-primary">
              Start time
            </label>
            <input
              id={`${ids}-time`}
              type="time"
              step={300}
              className={FIELD_CLASSES}
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-minutes`} className="text-sm font-medium text-text-primary">
              Length
            </label>
            <select
              id={`${ids}-minutes`}
              className={FIELD_CLASSES}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
            >
              {DURATION_CHOICES.map((m) => (
                <option key={m} value={m}>
                  {m} min
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${ids}-notes`} className="text-sm font-medium text-text-primary">
            Note for the team <span className="font-normal text-text-secondary">(optional)</span>
          </label>
          <textarea
            id={`${ids}-notes`}
            rows={2}
            maxLength={VISIT_NOTES_MAX}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-[var(--radius-md)] border border-border bg-surface px-2.5 py-2 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
          />
        </div>

        {error && (
          <p role="alert" className="text-sm text-error-text">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
