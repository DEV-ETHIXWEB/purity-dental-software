"use client";

import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { updatePractice, type PracticeSettings } from "@/lib/actions/update-practice";
import { cn } from "@/lib/cn";
import { formatCalendarDate } from "@/lib/datetime";
import { parseMoney } from "@/lib/invoice-rules";
import { WEEKDAY_LABELS, isDayKey, parseTime, toTimeField } from "@/lib/practice-hours";
import { IDLE_MINUTE_CHOICES } from "@/lib/practice-settings";

const SELECT =
  "h-10 w-full rounded-[var(--radius-md)] border border-border bg-surface px-3 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]";

/** A short list to pick from. The server accepts any real zone. */
const COMMON_ZONES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Phoenix",
  "America/Los_Angeles",
  "America/Anchorage",
  "Pacific/Honolulu",
  "America/Toronto",
  "Europe/London",
  "Europe/Dublin",
  "Asia/Kolkata",
  "Australia/Sydney",
  "UTC",
];

export function PracticeSettingsForm({ settings }: { settings: PracticeSettings }) {
  const router = useRouter();
  const ids = useId();
  const [values, setValues] = useState(settings);
  const [open, setOpen] = useState(toTimeField(settings.openMinutes));
  const [close, setClose] = useState(toTimeField(settings.closeMinutes));
  const [taxRate, setTaxRate] = useState(String(settings.taxRateBps / 100));
  const [newClosedDate, setNewClosedDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; error?: string } | null>(null);

  const zones = COMMON_ZONES.includes(settings.timezone) ? COMMON_ZONES : [settings.timezone, ...COMMON_ZONES];

  function set<K extends keyof PracticeSettings>(key: K, value: PracticeSettings[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setResult(null);
  }

  function addClosedDate() {
    if (!isDayKey(newClosedDate)) return;
    set("closedDates", [...new Set([...values.closedDates, newClosedDate])].sort());
    setNewClosedDate("");
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    // Reads "8.25" as 825 hundredths, the same way it reads money.
    const taxRateBps = taxRate.trim() === "" ? 0 : parseMoney(taxRate);
    if (taxRateBps === null) {
      setResult({ ok: false, error: "Enter the tax rate as a number, for example 8.25." });
      return;
    }
    // A date picked but not added yet is still meant to be saved.
    const closedDates = isDayKey(newClosedDate) ? [...values.closedDates, newClosedDate] : values.closedDates;
    setSaving(true);
    setResult(null);
    const answer = await updatePractice({
      ...values,
      openMinutes: parseTime(open) ?? -1,
      closeMinutes: parseTime(close) ?? -1,
      closedDates,
      taxRateBps,
    }).catch(() => ({ ok: false, error: "Couldn't save practice settings. Please try again." }));
    setResult(answer);
    if (answer.ok) {
      set("closedDates", [...new Set(closedDates)].sort());
      setResult(answer);
      setNewClosedDate("");
      router.refresh();
    }
    setSaving(false);
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6">
      <Card>
        <CardHeader className="flex-col items-start">
          <CardTitle>Practice details</CardTitle>
          <CardDescription>Shown to patients, and on invoices and emails.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Practice name"
            wrapperClassName="sm:col-span-2"
            value={values.name}
            onChange={(e) => set("name", e.target.value)}
          />
          <Input
            label="Phone"
            type="tel"
            hint="Patients see this number on their Call button."
            value={values.phone}
            onChange={(e) => set("phone", e.target.value)}
          />
          <Input
            label="Email"
            type="email"
            value={values.email}
            onChange={(e) => set("email", e.target.value)}
          />
          <Input
            label="Address"
            wrapperClassName="sm:col-span-2"
            value={values.addressLine}
            onChange={(e) => set("addressLine", e.target.value)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-col items-start">
          <CardTitle>Opening hours</CardTitle>
          <CardDescription>
            Patients can only book online inside these hours. Staff can still book around them.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-text-primary">Open on</legend>
            <div className="flex flex-wrap gap-2">
              {WEEKDAY_LABELS.map((label, day) => {
                const isOpen = values.workDays.includes(day);
                return (
                  <label
                    key={label}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border px-3 text-sm font-medium transition-colors sm:min-h-10",
                      isOpen
                        ? "border-[var(--color-brand-blue)] bg-info-bg text-info-text"
                        : "border-border text-text-primary hover:bg-surface-muted",
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={isOpen}
                      onChange={() =>
                        set(
                          "workDays",
                          isOpen ? values.workDays.filter((d) => d !== day) : [...values.workDays, day].sort(),
                        )
                      }
                      className="h-4 w-4 accent-[var(--color-brand-blue-text)]"
                    />
                    {label}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="grid grid-cols-2 gap-4 sm:max-w-sm">
            <Input label="Opens at" type="time" value={open} onChange={(e) => setOpen(e.target.value)} />
            <Input label="Closes at" type="time" value={close} onChange={(e) => setClose(e.target.value)} />
          </div>

          <div className="flex flex-col gap-1.5 sm:max-w-sm">
            <label htmlFor={`${ids}-zone`} className="text-sm font-medium text-text-primary">
              Time zone
            </label>
            <select
              id={`${ids}-zone`}
              value={values.timezone}
              onChange={(e) => set("timezone", e.target.value)}
              className={SELECT}
            >
              {zones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone.replace(/_/g, " ")}
                </option>
              ))}
            </select>
            {values.timezone !== settings.timezone && (
              <p className="text-xs text-warning-text">
                Visits already booked will show at a different time. Check the schedule after saving.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-end gap-2 sm:max-w-sm">
              <Input
                label="Holidays and other closed days"
                type="date"
                wrapperClassName="flex-1"
                value={newClosedDate}
                onChange={(e) => setNewClosedDate(e.target.value)}
              />
              <Button type="button" variant="outline" onClick={addClosedDate} disabled={!isDayKey(newClosedDate)}>
                Add
              </Button>
            </div>
            {values.closedDates.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {values.closedDates.map((day) => {
                  const label = formatCalendarDate(new Date(`${day}T00:00:00Z`));
                  return (
                    <li
                      key={day}
                      className="flex items-center gap-1 rounded-[var(--radius-md)] border border-border bg-surface-muted pl-3 text-sm text-text-primary"
                    >
                      {label}
                      <button
                        type="button"
                        aria-label={`Remove ${label}`}
                        onClick={() => set("closedDates", values.closedDates.filter((d) => d !== day))}
                        className="flex h-11 w-9 items-center justify-center rounded-[var(--radius-md)] text-text-secondary hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-brand-blue)] sm:h-9"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-col items-start">
          <CardTitle>Billing and security</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
          <Input
            label="Sales tax (%)"
            inputMode="decimal"
            hint="Added to new invoices. Leave at 0 if dental care isn't taxed where you are."
            value={taxRate}
            onChange={(e) => setTaxRate(e.target.value)}
          />
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-idle`} className="text-sm font-medium text-text-primary">
              Sign staff out after
            </label>
            <select
              id={`${ids}-idle`}
              value={values.staffIdleMinutes}
              onChange={(e) => set("staffIdleMinutes", Number(e.target.value))}
              className={SELECT}
              aria-describedby={`${ids}-idle-hint`}
            >
              {IDLE_MINUTE_CHOICES.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes} minutes without activity
                </option>
              ))}
            </select>
            <p id={`${ids}-idle-hint`} className="text-xs text-text-secondary">
              Protects patient records on a screen left open.
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save practice settings"}
        </Button>
        {result && (
          <p
            role={result.ok ? "status" : "alert"}
            className={cn("text-sm", result.ok ? "font-medium text-success-text" : "text-error-text")}
          >
            {result.ok ? "Saved." : result.error}
          </p>
        )}
      </div>
    </form>
  );
}
