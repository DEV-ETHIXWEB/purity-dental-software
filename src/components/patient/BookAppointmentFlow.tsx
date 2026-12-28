"use client";

import { useId, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { useClinicTimeZone } from "@/components/shell/ClinicTimeZone";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { CheckmarkIcon } from "@/components/ui/icons/purity-raster-icons";
import { bookPatientAppointment } from "@/lib/actions/patient-appointments";
import { PATIENT_PROCEDURES, minutesForProcedure } from "@/lib/appointment-options";
import { cn } from "@/lib/cn";
import type { Provider } from "@/lib/provider";
import { telHref } from "@/lib/validation/contact";
import { formatFriendlyDate, formatTime } from "./formatters";
import { OpeningPicker } from "./OpeningPicker";

export interface BookAppointmentFlowProps {
  /** Everyone a patient can book with. */
  providers: Pick<Provider, "id" | "name" | "role">[];
  /** Whoever they saw last. */
  defaultProviderId: string;
  phone: string | null;
  onBooked: () => void;
}

const EMERGENCY = "Emergency / Tooth Pain";

/** Books a visit: what for, who with, one of the times that are free, then a check before it's saved. */
export function BookAppointmentFlow({ providers, defaultProviderId, phone, onBooked }: BookAppointmentFlowProps) {
  const timeZone = useClinicTimeZone();
  const ids = useId();
  const [step, setStep] = useState<"choose" | "review" | "booked">("choose");
  const [procedureType, setProcedureType] = useState<string>(PATIENT_PROCEDURES[0]);
  const [providerId, setProviderId] = useState(defaultProviderId);
  const [time, setTime] = useState<Date | null>(null);
  /** Goes up when a time turns out to be taken, so the list is fetched afresh. */
  const [round, setRound] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const provider = providers.find((p) => p.id === providerId) ?? providers[0];
  const tel = telHref(phone);

  function choose(change: () => void) {
    change();
    setTime(null);
    setError(null);
  }

  async function handleConfirm() {
    if (!time || saving) return;
    setSaving(true);
    setError(null);
    try {
      const result = await bookPatientAppointment({
        providerId: provider.id,
        procedureType,
        startTime: time.toISOString(),
      });
      if (result.ok) {
        setStep("booked");
        onBooked();
        return;
      }
      setError(result.error ?? "Couldn't book this visit. Please try again.");
      setTime(null);
      setRound((n) => n + 1);
      setStep("choose");
    } catch {
      setError("Couldn't book this visit. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  if (step === "booked" && time) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-success-bg">
            <CheckmarkIcon className="h-8 w-8" aria-hidden="true" />
          </div>
          <div role="status">
            <p className="text-lg font-semibold text-text-primary">You&apos;re booked</p>
            <p className="mt-1 text-sm text-text-secondary">
              {procedureType} with {provider.name} on {formatFriendlyDate(time, timeZone)} at{" "}
              {formatTime(time, timeZone)}.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={() => {
              setTime(null);
              setRound((n) => n + 1);
              setStep("choose");
            }}
          >
            Book another visit
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="flex-col items-start">
        <CardTitle>{step === "choose" ? "Book a visit" : "Check the details"}</CardTitle>
        <CardDescription>
          {step === "choose" ? "Pick a reason and a time that works for you." : "Then confirm to book it."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {error && (
          <p role="alert" className="text-sm text-error-text">
            {error}
          </p>
        )}
        {step === "choose" ? (
          <>
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-text-primary">What&apos;s it for?</legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {PATIENT_PROCEDURES.map((option) => (
                  <label
                    key={option}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-lg)] border px-4 py-2.5 text-sm font-medium transition-colors",
                      procedureType === option
                        ? "border-[var(--color-brand-blue)] bg-info-bg text-info-text"
                        : "border-border text-text-primary hover:bg-surface-muted",
                    )}
                  >
                    <input
                      type="radio"
                      name={`${ids}-procedure`}
                      checked={procedureType === option}
                      onChange={() => choose(() => setProcedureType(option))}
                      className="h-4 w-4 accent-[var(--color-brand-blue-text)]"
                    />
                    {option}
                  </label>
                ))}
              </div>
            </fieldset>

            {procedureType === EMERGENCY && (
              <p className="rounded-[var(--radius-lg)] bg-warning-bg px-4 py-3 text-sm text-warning-text">
                {tel ? (
                  <>
                    If you&apos;re in pain now, call us on{" "}
                    <a href={tel} className="font-semibold underline">
                      {phone}
                    </a>
                    . We may be able to see you sooner.
                  </>
                ) : (
                  "If you're in pain now, please contact the practice. We may be able to see you sooner."
                )}{" "}
                For severe swelling or trouble breathing, go to an emergency room.
              </p>
            )}

            {providers.length > 1 && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${ids}-provider`} className="text-sm font-medium text-text-primary">
                  Who would you like to see?
                </label>
                <select
                  id={`${ids}-provider`}
                  value={provider.id}
                  onChange={(e) => choose(() => setProviderId(e.target.value))}
                  className="h-11 w-full rounded-[var(--radius-md)] border border-border bg-surface px-3 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)] sm:max-w-sm"
                >
                  {providers.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name} ({option.role === "HYGIENIST" ? "Hygienist" : "Dentist"})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium text-text-primary">Choose a time</p>
              <OpeningPicker
                key={`${provider.id} ${procedureType} ${round}`}
                search={{ providerId: provider.id, procedureType }}
                value={time}
                onChange={setTime}
              />
            </div>

            <Button onClick={() => setStep("review")} disabled={!time} className="min-h-11 self-start">
              Continue
            </Button>
          </>
        ) : (
          time && (
            <>
              <dl className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-border bg-surface-muted p-4 text-sm">
                <Detail label="What for" value={procedureType} />
                <Detail label="When" value={`${formatFriendlyDate(time, timeZone)}, ${formatTime(time, timeZone)}`} />
                <Detail label="How long" value={`About ${minutesForProcedure(procedureType)} minutes`} />
                <Detail label="With" value={provider.name} />
              </dl>
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="ghost" className="min-h-11" disabled={saving} onClick={() => setStep("choose")}>
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  Back
                </Button>
                <Button className="min-h-11" disabled={saving} onClick={handleConfirm}>
                  {saving ? "Booking…" : "Book this visit"}
                </Button>
              </div>
            </>
          )
        )}
      </CardContent>
    </Card>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-text-secondary">{label}</dt>
      <dd className="text-right font-medium text-text-primary">{value}</dd>
    </div>
  );
}
