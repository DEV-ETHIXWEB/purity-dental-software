"use client";

import { cn } from "@/lib/cn";

export interface MedicalHistoryValues {
  medicalAlerts: string;
  conditions: string;
  medications: string;
  noKnownAllergies: boolean;
}

const LISTS = [
  { field: "medicalAlerts", label: "Allergies and alerts", placeholder: "Penicillin allergy\nLatex allergy" },
  { field: "conditions", label: "Medical conditions", placeholder: "Type 2 diabetes" },
  { field: "medications", label: "Current medicines", placeholder: "Metformin 500mg, twice daily" },
] as const;

export interface MedicalHistoryFieldsProps {
  idPrefix: string;
  values: MedicalHistoryValues;
  onChange: (change: Partial<MedicalHistoryValues>) => void;
  errors?: Partial<Record<keyof MedicalHistoryValues, string>>;
}

/** The medical questions, shared by the registration form and the edit window. */
export function MedicalHistoryFields({ idPrefix, values, onChange, errors = {} }: MedicalHistoryFieldsProps) {
  return (
    <div className="flex flex-col gap-4">
      {LISTS.map(({ field, label, placeholder }) => {
        const id = `${idPrefix}-${field}`;
        const error = errors[field];
        return (
          <div key={field} className="flex flex-col gap-1.5">
            <label htmlFor={id} className="text-sm font-medium text-text-primary">
              {label} <span className="font-normal text-text-secondary">(one per line)</span>
            </label>
            <textarea
              id={id}
              rows={2}
              value={values[field]}
              onChange={(e) => onChange({ [field]: e.target.value })}
              placeholder={placeholder}
              disabled={field === "medicalAlerts" && values.noKnownAllergies}
              aria-invalid={!!error}
              aria-describedby={error ? `${id}-error` : undefined}
              className={cn(
                "w-full rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2 text-sm text-text-primary placeholder:text-text-secondary",
                "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]",
                "disabled:bg-surface-muted disabled:opacity-60",
                error && "border-error",
              )}
            />
            {error && (
              <p id={`${id}-error`} role="alert" className="text-xs font-medium text-error-text">
                {error}
              </p>
            )}
            {field === "medicalAlerts" && (
              <label className="flex min-h-11 items-center gap-2 self-start text-sm text-text-primary sm:min-h-0">
                <input
                  type="checkbox"
                  checked={values.noKnownAllergies}
                  onChange={(e) => onChange({ noKnownAllergies: e.target.checked })}
                  // Ticking it with allergies typed in would contradict them.
                  disabled={values.medicalAlerts.trim() !== ""}
                  className="h-4 w-4 rounded border-border-strong accent-[var(--color-brand-blue)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)] disabled:opacity-50"
                />
                No known allergies
              </label>
            )}
          </div>
        );
      })}
    </div>
  );
}
