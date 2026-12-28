import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Avatar } from "@/components/ui/Avatar";
import { MedicalAlerts } from "@/components/dentist/MedicalAlerts";
import { RecallStatusBadge } from "@/components/dentist/PatientStatusBadge";
import { formatCalendarDate } from "@/lib/datetime";
import { SEX_LABEL, patientAge, patientFullName } from "@/lib/patient-format";
import type { Patient } from "@/generated/prisma/client";

export interface PatientProfileHeaderProps {
  patient: Patient;
  /** Usually the "Log treatment" button. */
  action?: ReactNode;
  /** "section" drops the card, for a page that puts identity, contact and billing in one. */
  variant?: "standalone" | "section";
}

export function PatientProfileHeader({ patient, action, variant = "standalone" }: PatientProfileHeaderProps) {
  const name = patientFullName(patient);
  return (
    <div
      className={cn(
        "flex flex-col items-start gap-4",
        variant === "standalone"
          ? "rounded-[var(--radius-xl)] border border-border bg-surface p-5 shadow-card sm:flex-row sm:items-center sm:justify-between"
          : "p-4",
      )}
    >
      <div className="flex items-center gap-4">
        <Avatar name={name} src={patient.photoUrl ?? undefined} size="lg" />
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-text-primary [overflow-wrap:anywhere]">{name}</h1>
          <p className="text-sm text-text-secondary">
            {formatCalendarDate(new Date(patient.dateOfBirth))} ({patientAge(patient)} yrs) · {SEX_LABEL[patient.sex]}
          </p>
          <div className="mt-2">
            <RecallStatusBadge status={patient.recallStatus} />
          </div>
          {/* Up here rather than in a tab: it has to be in view whichever tab someone is working in. */}
          <MedicalAlerts patient={patient} className="mt-2" />
        </div>
      </div>
      {action}
    </div>
  );
}
