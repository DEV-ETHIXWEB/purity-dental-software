"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useCan } from "@/components/auth/Permissions";
import { useClinicTimeZone } from "@/components/shell/ClinicTimeZone";
import { MedicalAlerts } from "@/components/dentist/MedicalAlerts";
import {
  MedicalHistoryFields,
  type MedicalHistoryValues,
} from "@/components/dentist/MedicalHistoryFields";
import { updateMedicalHistory } from "@/lib/actions/update-medical-history";
import { formatClinicDate } from "@/lib/datetime";
import { allergyStatus } from "@/lib/medical-history";
import { patientFullName } from "@/lib/patient-format";
import type { Patient } from "@/generated/prisma/client";
import { attempt } from "@/lib/attempt";

function EntryList({ title, entries }: { title: string; entries: string[] }) {
  return (
    <div>
      <h4 className="text-xs font-medium text-text-secondary">{title}</h4>
      {entries.length > 0 ? (
        <ul className="mt-1 flex flex-col gap-0.5 text-sm text-text-primary">
          {entries.map((entry) => (
            <li key={entry} className="[overflow-wrap:anywhere]">
              {entry}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-sm text-text-secondary">None recorded</p>
      )}
    </div>
  );
}

/** Allergies, conditions and current medicines, with the window that edits them. */
export function MedicalHistorySection({ patient }: { patient: Patient }) {
  const router = useRouter();
  const timeZone = useClinicTimeZone();
  const can = useCan();
  const idPrefix = useId();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{
    values: MedicalHistoryValues;
    /** The patient as they were on opening, so the server can tell if they changed meanwhile. */
    openedWith: Patient;
  } | null>(null);

  function startEdit() {
    setForm({
      openedWith: patient,
      values: {
        medicalAlerts: patient.medicalAlerts.join("\n"),
        conditions: patient.conditions.join("\n"),
        medications: patient.medications.join("\n"),
        noKnownAllergies: allergyStatus(patient) === "none",
      },
    });
    setError(null);
    setOpen(true);
  }

  async function handleSave() {
    if (!form || saving) return;
    setSaving(true);
    setError(null);
    const { medicalAlerts, conditions, medications } = form.openedWith;
    const result = await attempt(updateMedicalHistory({
      patientId: patient.id,
      ...form.values,
      openedWith: { medicalAlerts, conditions, medications },
    }));
    setSaving(false);
    if (result.ok) {
      setOpen(false);
      router.refresh();
    } else {
      setError(result.error ?? "Couldn't save the medical history.");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[15px] font-semibold tracking-tight text-text-primary">Medical History</h3>
        {can("clinical.manage") && (
          <Button variant="ghost" size="sm" onClick={startEdit} aria-label="Edit medical history">
            <Pencil className="h-4 w-4" aria-hidden="true" />
            Edit
          </Button>
        )}
      </div>

      <div>
        <h4 className="text-xs font-medium text-text-secondary">Allergies and alerts</h4>
        <MedicalAlerts patient={patient} className="mt-1.5" />
      </div>
      <EntryList title="Conditions" entries={patient.conditions} />
      <EntryList title="Current medicines" entries={patient.medications} />
      {patient.medicalReviewedAt && (
        <p className="text-xs text-text-secondary">
          Last updated {formatClinicDate(patient.medicalReviewedAt, timeZone)}
        </p>
      )}

      {form && (
        <Modal
          open={open}
          onClose={() => !saving && setOpen(false)}
          title="Medical history"
          description={`Check these with ${patientFullName(patient)}.`}
          footer={
            <>
              {error && (
                <p role="alert" className="mr-auto text-sm text-error-text">
                  {error}
                </p>
              )}
              <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? "Saving…" : "Save"}
              </Button>
            </>
          }
        >
          <MedicalHistoryFields
            idPrefix={idPrefix}
            values={form.values}
            onChange={(change) =>
              setForm((prev) => prev && { ...prev, values: { ...prev.values, ...change } })
            }
          />
        </Modal>
      )}
    </div>
  );
}
