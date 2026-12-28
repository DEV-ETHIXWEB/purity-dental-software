import { TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/cn";
import { allergyStatus } from "@/lib/medical-history";
import type { Patient } from "@/generated/prisma/client";

export type PatientAlerts = Pick<Patient, "medicalAlerts" | "medicalReviewedAt">;

/**
 * A patient's allergies and alerts, for anywhere someone is about to treat or
 * prescribe. Always says something: "No known allergies" is an answer and
 * "Allergies not recorded" is a warning, and a blank space would be neither.
 */
export function MedicalAlerts({ patient, className }: { patient: PatientAlerts; className?: string }) {
  const status = allergyStatus(patient);

  if (status === "none") {
    return <p className={cn("text-sm text-text-secondary", className)}>No known allergies</p>;
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      <span className="sr-only">Allergies and alerts:</span>
      {status === "unknown" ? (
        <Badge tone="warning">
          <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Allergies not recorded
        </Badge>
      ) : (
        patient.medicalAlerts.map((alert) => (
          <Badge key={alert} tone="error" className="max-w-full leading-snug [overflow-wrap:anywhere]">
            <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {alert}
          </Badge>
        ))
      )}
    </div>
  );
}
