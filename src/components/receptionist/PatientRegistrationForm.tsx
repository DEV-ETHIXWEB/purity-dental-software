"use client";

import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, CheckCircle2 } from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { MedicalHistoryFields } from "@/components/dentist/MedicalHistoryFields";
import { cn } from "@/lib/cn";
import { registerPatient, type PossibleDuplicate } from "@/lib/actions/register-patient";
import { formatCalendarDate } from "@/lib/datetime";
import {
  patientRegistrationSchema,
  type PatientRegistrationFormValues,
  type PatientRegistrationInput,
  type PatientRegistrationErrors,
} from "@/lib/patient-registration-schema";

const SEX_OPTIONS: { value: PatientRegistrationInput["sex"]; label: string }[] = [
  { value: "FEMALE", label: "Female" },
  { value: "MALE", label: "Male" },
  { value: "OTHER", label: "Other" },
];

const EMPTY_FORM: PatientRegistrationFormValues = {
  firstName: "",
  lastName: "",
  dateOfBirth: "",
  sex: "",
  phone: "",
  email: "",
  insuranceProvider: "",
  insurancePlan: "",
  medicalAlerts: "",
  conditions: "",
  medications: "",
  noKnownAllergies: false,
};

/** New-patient form. The same rules run here and in `registerPatient`, and that one is the check that counts. */
export function PatientRegistrationForm() {
  const router = useRouter();
  const formId = useId();
  const [values, setValues] = useState<PatientRegistrationFormValues>(EMPTY_FORM);
  const [errors, setErrors] = useState<PatientRegistrationErrors>({});
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<PossibleDuplicate[]>([]);

  function setFields(change: Partial<PatientRegistrationFormValues>) {
    setValues((prev) => ({ ...prev, ...change }));
    setDuplicates([]);
    // Clear that field's error as soon as the person edits it again, rather
    // than making them resubmit to find out it's fixed.
    setErrors((prev) => {
      const next = { ...prev };
      for (const field of Object.keys(change)) delete next[field as keyof PatientRegistrationErrors];
      return next;
    });
  }

  function setField<K extends keyof PatientRegistrationFormValues>(
    field: K,
    value: PatientRegistrationFormValues[K],
  ) {
    setFields({ [field]: value });
  }

  async function submit(confirmedNew: boolean) {
    setSubmitError(null);

    const result = patientRegistrationSchema.safeParse(values);
    if (!result.success) {
      const fieldErrors: PatientRegistrationErrors = {};
      for (const issue of result.error.issues) {
        const field = issue.path[0] as keyof PatientRegistrationInput | undefined;
        if (field && !fieldErrors[field]) {
          fieldErrors[field] = issue.message;
        }
      }
      setErrors(fieldErrors);
      // Move focus to the first invalid field so keyboard/screen-reader users
      // land directly on what needs fixing.
      const firstField = Object.keys(fieldErrors)[0];
      if (firstField) {
        document.getElementById(`${formId}-${firstField}`)?.focus();
      }
      return;
    }

    setStatus("submitting");

    try {
      // As typed, not as parsed: the action runs the same schema over it.
      const formPayload = new FormData();
      for (const [key, value] of Object.entries(values)) formPayload.set(key, String(value));
      if (confirmedNew) formPayload.set("confirmedNew", "true");

      const actionResult = await registerPatient(formPayload);

      if (actionResult.status === "success") {
        setStatus("success");
        router.push(`/receptionist/patients/${actionResult.patientId}`);
        return;
      }

      if (actionResult.status === "duplicate") {
        setStatus("idle");
        setDuplicates(actionResult.matches);
        return;
      }

      setStatus("error");
      setSubmitError(actionResult.message);
      if (actionResult.fieldErrors) {
        setErrors(actionResult.fieldErrors as PatientRegistrationErrors);
      }
    } catch {
      setStatus("error");
      setSubmitError("Something went wrong while registering this patient. Please try again.");
    }
  }

  const isSubmitting = status === "submitting" || status === "success";

  return (
    <Card>
      <CardHeader className="flex-col items-start gap-1">
        <CardTitle>Patient Details</CardTitle>
        <CardDescription>
          Fields marked required must be completed before the patient record can be created.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            void submit(false);
          }}
          className="flex flex-col gap-6">
          <fieldset className="flex flex-col gap-4" disabled={isSubmitting}>
            <legend className="mb-1 text-sm font-semibold text-text-primary">Personal Information</legend>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                id={`${formId}-firstName`}
                label="First name"
                required
                value={values.firstName}
                error={errors.firstName}
                onChange={(v) => setField("firstName", v)}
                autoComplete="given-name"
              />
              <FormField
                id={`${formId}-lastName`}
                label="Last name"
                required
                value={values.lastName}
                error={errors.lastName}
                onChange={(v) => setField("lastName", v)}
                autoComplete="family-name"
              />
              <FormField
                id={`${formId}-dateOfBirth`}
                label="Date of birth"
                required
                type="date"
                value={values.dateOfBirth}
                error={errors.dateOfBirth}
                onChange={(v) => setField("dateOfBirth", v)}
                autoComplete="bday"
              />
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${formId}-sex`} className="text-sm font-medium text-text-primary">
                  Sex on file <span aria-hidden="true">*</span>
                </label>
                <select
                  id={`${formId}-sex`}
                  value={values.sex}
                  onChange={(e) => setField("sex", e.target.value as PatientRegistrationInput["sex"])}
                  aria-invalid={!!errors.sex}
                  aria-describedby={errors.sex ? `${formId}-sex-error` : undefined}
                  className={cn(
                    "h-10 rounded-[var(--radius-md)] border border-border bg-surface px-3 text-sm text-text-primary",
                    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]",
                    "disabled:opacity-50 disabled:pointer-events-none",
                    errors.sex && "border-error",
                  )}
                >
                  <option value="" disabled>
                    Select…
                  </option>
                  {SEX_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {errors.sex && (
                  <p id={`${formId}-sex-error`} className="text-xs font-medium text-error-text">
                    {errors.sex}
                  </p>
                )}
              </div>
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-4" disabled={isSubmitting}>
            <legend className="mb-1 text-sm font-semibold text-text-primary">Contact Information</legend>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                id={`${formId}-phone`}
                label="Phone"
                required
                type="tel"
                value={values.phone}
                error={errors.phone}
                onChange={(v) => setField("phone", v)}
                autoComplete="tel"
                placeholder="(555) 123-4567"
              />
              <FormField
                id={`${formId}-email`}
                label="Email (needed for online access)"
                type="email"
                value={values.email}
                error={errors.email}
                onChange={(v) => setField("email", v)}
                autoComplete="email"
                placeholder="patient@example.com"
              />
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-4" disabled={isSubmitting}>
            <legend className="mb-1 text-sm font-semibold text-text-primary">
              Medical history{" "}
              <span className="font-normal text-text-secondary">
                (not asked yet? Leave it blank and the record will say so)
              </span>
            </legend>
            <MedicalHistoryFields idPrefix={formId} values={values} onChange={setFields} errors={errors} />
          </fieldset>

          <fieldset className="flex flex-col gap-4" disabled={isSubmitting}>
            <legend className="mb-1 text-sm font-semibold text-text-primary">
              Insurance{" "}
              <span className="font-normal text-text-secondary">(leave blank for self-pay)</span>
            </legend>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                id={`${formId}-insuranceProvider`}
                label="Insurance provider"
                value={values.insuranceProvider}
                error={errors.insuranceProvider}
                onChange={(v) => setField("insuranceProvider", v)}
                placeholder="Delta Dental"
              />
              <FormField
                id={`${formId}-insurancePlan`}
                label="Insurance plan"
                value={values.insurancePlan}
                error={errors.insurancePlan}
                onChange={(v) => setField("insurancePlan", v)}
                placeholder="PPO Plus"
              />
            </div>
          </fieldset>

          {submitError && (
            <p role="alert" className="rounded-[var(--radius-md)] bg-error-bg px-3 py-2 text-sm font-medium text-error-text">
              {submitError}
            </p>
          )}

          {duplicates.length > 0 && (
            <div role="alert" className="flex flex-col gap-3 rounded-[var(--radius-lg)] bg-warning-bg p-4">
              <p className="text-sm font-medium text-warning-text">
                {duplicates.length === 1 ? "Someone like this is" : "People like this are"} already on file.
                Open the record to check before adding another.
              </p>
              <ul className="flex flex-col gap-2">
                {duplicates.map((match) => (
                  <li key={match.id}>
                    <Link
                      href={`/receptionist/patients/${match.id}`}
                      className="flex flex-wrap items-baseline gap-x-2 rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2.5 text-sm hover:border-border-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
                    >
                      <span className="font-medium text-text-primary">{match.name}</span>
                      <span className="text-text-secondary">
                        Born {formatCalendarDate(match.dateOfBirth)}
                        {match.phone && ` · ${match.phone}`}
                        {match.archived && " · Archived"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="self-start"
                disabled={isSubmitting}
                onClick={() => void submit(true)}
              >
                This is a different person, register
              </Button>
            </div>
          )}

          <div className="flex items-center gap-3">
            <Button type="submit" disabled={isSubmitting || duplicates.length > 0}>
              {status === "submitting" && (
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              )}
              {status === "success" && <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
              {status === "submitting"
                ? "Registering…"
                : status === "success"
                  ? "Registered"
                  : "Register Patient"}
            </Button>
            <p className="text-xs text-text-secondary" aria-live="polite">
              {status === "submitting" && "Creating the patient record…"}
              {status === "success" && "Patient registered. Opening their profile…"}
            </p>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

interface FormFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  required?: boolean;
  type?: string;
  autoComplete?: string;
  placeholder?: string;
}

function FormField({
  id,
  label,
  value,
  onChange,
  error,
  required,
  type = "text",
  autoComplete,
  placeholder,
}: FormFieldProps) {
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <Input
        id={id}
        label={`${label}${required ? " *" : ""}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        type={type}
        autoComplete={autoComplete}
        placeholder={placeholder}
        required={required}
        aria-invalid={!!error}
        aria-describedby={errorId}
        className={cn(error && "border-error focus-visible:outline-error")}
      />
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-error-text">
          {error}
        </p>
      )}
    </div>
  );
}
