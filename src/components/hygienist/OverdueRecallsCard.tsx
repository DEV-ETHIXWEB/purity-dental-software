"use client";

import { useState } from "react";
import { BellRing } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/Card";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { RecallAlertModal } from "@/components/hygienist/RecallAlertModal";
import { useCan } from "@/components/auth/Permissions";
import { patientFullName } from "@/lib/patient-format";
import type { FollowUp } from "@/lib/data/patients";

export interface OverdueRecallsCardProps {
  patients: FollowUp[];
  /** Ids reminded within the cooldown, from `recentlyRemindedPatientIds`, so "Sent" survives a reload. */
  remindedPatientIds: string[];
}

/** Patients due back with nothing booked, each with a button to remind them. */
export function OverdueRecallsCard({ patients, remindedPatientIds }: OverdueRecallsCardProps) {
  const [activePatientId, setActivePatientId] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});
  const mayRemind = useCan()("messaging.reply");

  const activePatient = patients.find((p) => p.id === activePatientId) ?? null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Due for recall</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {patients.length === 0 ? (
          <p className="text-sm text-text-secondary">Nobody is due for a recall visit.</p>
        ) : (
          patients.map((patient) => {
            const name = patientFullName(patient);
            const wasSent = sentIds[patient.id] || remindedPatientIds.includes(patient.id);
            return (
              <div key={patient.id} className="flex min-w-0 items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={name} src={patient.photoUrl} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-text-primary [overflow-wrap:anywhere]">{name}</p>
                    <p className="text-xs text-text-secondary">{patient.recallStatus}</p>
                  </div>
                </div>
                {mayRemind && (
                  <Button
                    size="sm"
                    variant={wasSent ? "secondary" : "outline"}
                    onClick={() => setActivePatientId(patient.id)}
                    disabled={wasSent}
                    aria-label={wasSent ? `Reminder sent to ${name}` : `Remind ${name}`}
                    className="shrink-0"
                  >
                    <BellRing className="h-4 w-4" aria-hidden="true" />
                    {wasSent ? "Sent" : "Remind"}
                  </Button>
                )}
              </div>
            );
          })
        )}
      </CardContent>

      {activePatient && (
        <RecallAlertModal
          open={!!activePatientId}
          onClose={() => setActivePatientId(null)}
          patient={activePatient}
          onSent={() => setSentIds((prev) => ({ ...prev, [activePatient.id]: true }))}
        />
      )}
    </Card>
  );
}
