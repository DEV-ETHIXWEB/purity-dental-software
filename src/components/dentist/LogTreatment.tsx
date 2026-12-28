"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { ClipboardPlus, Trash2 } from "lucide-react";
import { useCan } from "@/components/auth/Permissions";
import { InsuranceAndTotal, insuranceCents } from "@/components/billing/InsuranceAndTotal";
import { MedicalAlerts, type PatientAlerts } from "@/components/dentist/MedicalAlerts";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { logTreatmentAndSendToBilling } from "@/lib/actions/log-treatment";
import { formatCentsAsCurrency } from "@/lib/billing-format";
import { CLINICAL_NOTE_MAX } from "@/lib/clinical-notes";
import { MAX_INVOICE_LINES } from "@/lib/invoice-rules";
import { newSubmissionId } from "@/lib/submission-id";
import type { FeeOption } from "@/lib/data/fees";

interface DraftService {
  key: string;
  fee: FeeOption;
  tooth: string;
  quantity: string;
}

interface Draft {
  services: DraftService[];
  insurance: string;
  notes: string;
  submissionId: string;
}

export interface LogTreatmentProps {
  patient: PatientAlerts & { id: string };
  patientName: string;
  fees: FeeOption[];
  taxRateBps: number;
}

/** "Log treatment": what was done today, billed at the practice's own prices. */
export function LogTreatment({ patient, patientName, fees, taxRateBps }: LogTreatmentProps) {
  const router = useRouter();
  const ids = useId();
  const can = useCan();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!can("treatment.log")) return null;

  function update(changes: Partial<Draft>) {
    setDraft((current) => (current ? { ...current, ...changes } : current));
    setError(null);
  }

  function updateService(key: string, changes: Partial<DraftService>) {
    if (draft) update({ services: draft.services.map((s) => (s.key === key ? { ...s, ...changes } : s)) });
  }

  function addService(feeId: string) {
    const fee = fees.find((f) => f.id === feeId);
    if (fee && draft) {
      update({ services: [...draft.services, { key: newSubmissionId(), fee, tooth: "", quantity: "1" }] });
    }
  }

  async function handleSave() {
    if (!draft || saving) return;
    if (draft.services.length === 0) return setError("Add at least one procedure.");
    const covered = insuranceCents(draft.insurance);
    if (covered === null) return setError("Enter the insurance amount as a number, such as 80.00.");
    setSaving(true);
    setError(null);
    try {
      const result = await logTreatmentAndSendToBilling({
        patientId: patient.id,
        services: draft.services.map((s) => ({
          feeItemId: s.fee.id,
          quantity: Number(s.quantity),
          tooth: s.tooth,
        })),
        insuranceCents: covered,
        notes: draft.notes,
        submissionId: draft.submissionId,
      });
      if (!result.ok) return setError(result.error ?? "Couldn't save this treatment. Please try again.");
      setDraft(null);
      router.refresh();
    } catch {
      setError("Couldn't save this treatment. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const subtotalCents = (draft?.services ?? []).reduce(
    (sum, s) => sum + s.fee.priceCents * (Number(s.quantity) || 0),
    0,
  );

  return (
    <>
      <Button
        onClick={() => {
          setError(null);
          setDraft({ services: [], insurance: "", notes: "", submissionId: newSubmissionId() });
        }}
      >
        <ClipboardPlus className="h-4 w-4" aria-hidden="true" />
        Log treatment
      </Button>

      <Modal
        open={draft !== null}
        onClose={() => !saving && setDraft(null)}
        title="Log treatment"
        description={`Record what was done for ${patientName} and send the bill.`}
        footer={
          <>
            <Button variant="outline" onClick={() => setDraft(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? "Saving…" : "Save and send bill"}
            </Button>
          </>
        }
      >
        {draft && (
          <div className="flex flex-col gap-5">
            <MedicalAlerts patient={patient} />

            <div className="flex flex-col gap-3">
              <label htmlFor={`${ids}-fee`} className="text-sm font-medium text-text-primary">
                What was done?
              </label>
              {draft.services.length > 0 && (
                <ul className="flex flex-col gap-2">
                  {draft.services.map((service) => (
                    <li key={service.key} className="rounded-[var(--radius-md)] border border-border p-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 text-sm font-medium text-text-primary [overflow-wrap:anywhere]">
                          {service.fee.name}
                          <span className="block text-xs font-normal text-text-secondary">
                            {formatCentsAsCurrency(service.fee.priceCents)}
                            {service.fee.procedureCode ? ` · ${service.fee.procedureCode}` : ""}
                          </span>
                        </p>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="-mr-2 -mt-2 shrink-0"
                          aria-label={`Remove ${service.fee.name}`}
                          onClick={() =>
                            update({ services: draft.services.filter((s) => s.key !== service.key) })
                          }
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <Input
                          label="Tooth"
                          placeholder="Optional"
                          maxLength={20}
                          className="w-full"
                          value={service.tooth}
                          onChange={(e) => updateService(service.key, { tooth: e.target.value })}
                        />
                        <Input
                          label="Quantity"
                          type="number"
                          min={1}
                          className="w-full"
                          value={service.quantity}
                          onChange={(e) => updateService(service.key, { quantity: e.target.value })}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {fees.length === 0 ? (
                <p className="text-sm text-text-secondary">
                  The price list is empty. An admin can add services under Admin, Practice.
                </p>
              ) : (
                draft.services.length < MAX_INVOICE_LINES && (
                  <select
                    id={`${ids}-fee`}
                    value=""
                    onChange={(e) => addService(e.target.value)}
                    className="h-10 w-full rounded-[var(--radius-md)] border border-border bg-surface px-2.5 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
                  >
                    <option value="">Add a procedure…</option>
                    {fees.map((fee) => (
                      <option key={fee.id} value={fee.id}>
                        {fee.name} ({formatCentsAsCurrency(fee.priceCents)})
                      </option>
                    ))}
                  </select>
                )
              )}
            </div>

            <InsuranceAndTotal
              subtotalCents={subtotalCents}
              insurance={draft.insurance}
              onInsuranceChange={(insurance) => update({ insurance })}
              taxRateBps={taxRateBps}
            />

            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${ids}-notes`} className="text-sm font-medium text-text-primary">
                Clinical note <span className="font-normal text-text-secondary">(optional)</span>
              </label>
              <textarea
                id={`${ids}-notes`}
                rows={3}
                maxLength={CLINICAL_NOTE_MAX}
                value={draft.notes}
                onChange={(e) => update({ notes: e.target.value })}
                aria-describedby={`${ids}-notes-hint`}
                className="w-full rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
              />
              <p id={`${ids}-notes-hint`} className="text-xs text-text-secondary">
                Kept in the patient&apos;s clinical notes. It isn&apos;t on the bill.
              </p>
            </div>

            {error && (
              <p role="alert" className="text-sm text-error-text">
                {error}
              </p>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
