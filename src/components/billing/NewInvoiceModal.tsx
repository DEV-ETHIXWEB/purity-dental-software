"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { useCan } from "@/components/auth/Permissions";
import { InsuranceAndTotal, insuranceCents } from "@/components/billing/InsuranceAndTotal";
import { PatientPicker } from "@/components/dentist/PatientPicker";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { createManualInvoiceAction } from "@/lib/actions/create-manual-invoice";
import { formatCentsAsCurrency } from "@/lib/billing-format";
import { INVOICE_NOTES_MAX, MAX_INVOICE_LINES, parseMoney, type InvoiceLineInput } from "@/lib/invoice-rules";
import { newSubmissionId } from "@/lib/submission-id";
import type { FeeOption } from "@/lib/data/fees";
import type { PatientOption } from "@/lib/data/patients";

/** One item as typed. */
interface DraftLine {
  key: string;
  description: string;
  procedureCode: string;
  tooth: string;
  quantity: string;
  price: string;
}

const blankLine = (): DraftLine => ({
  key: newSubmissionId(),
  description: "",
  procedureCode: "",
  tooth: "",
  quantity: "1",
  price: "",
});

const isBlank = (line: DraftLine) => !line.description.trim() && !line.price.trim();

interface Draft {
  patient: PatientOption | null;
  lines: DraftLine[];
  insurance: string;
  notes: string;
  submissionId: string;
}

const newDraft = (): Draft => ({
  patient: null,
  lines: [blankLine()],
  insurance: "",
  notes: "",
  submissionId: newSubmissionId(),
});

export interface NewInvoiceModalProps {
  fees: FeeOption[];
  taxRateBps: number;
  /** Portal route prefix for the invoice it opens afterwards. */
  basePath: string;
}

/** Bills a patient for something that wasn't logged as treatment. */
export function NewInvoiceModal({ fees, taxRateBps, basePath }: NewInvoiceModalProps) {
  const router = useRouter();
  const ids = useId();
  const can = useCan();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!can("billing.manage")) return null;

  function update(changes: Partial<Draft>) {
    setDraft((current) => (current ? { ...current, ...changes } : current));
    setError(null);
  }

  function updateLine(key: string, changes: Partial<DraftLine>) {
    if (!draft) return;
    update({ lines: draft.lines.map((line) => (line.key === key ? { ...line, ...changes } : line)) });
  }

  function addFee(feeId: string) {
    const fee = fees.find((f) => f.id === feeId);
    if (!fee || !draft) return;
    const line: DraftLine = {
      ...blankLine(),
      description: fee.name,
      procedureCode: fee.procedureCode ?? "",
      price: (fee.priceCents / 100).toFixed(2),
    };
    update({ lines: [...draft.lines.filter((l) => !isBlank(l)), line] });
  }

  function close() {
    if (saving) return;
    setDraft(null);
    setError(null);
  }

  async function handleCreate() {
    if (!draft || saving) return;
    if (!draft.patient) return setError("Choose a patient.");
    const filled = draft.lines.filter((line) => !isBlank(line));
    if (filled.length === 0) return setError("Add at least one item.");
    const lines: InvoiceLineInput[] = [];
    for (const [index, line] of filled.entries()) {
      const unitPriceCents = parseMoney(line.price);
      if (unitPriceCents === null) {
        return setError(`Item ${index + 1}: enter a price such as 120.00.`);
      }
      lines.push({
        description: line.description,
        procedureCode: line.procedureCode,
        tooth: line.tooth,
        quantity: Number(line.quantity),
        unitPriceCents,
      });
    }
    const covered = insuranceCents(draft.insurance);
    if (covered === null) return setError("Enter the insurance amount as a number, such as 80.00.");

    setSaving(true);
    setError(null);
    try {
      const result = await createManualInvoiceAction({
        patientId: draft.patient.id,
        lines,
        insuranceCents: covered,
        notes: draft.notes,
        submissionId: draft.submissionId,
      });
      if (!result.ok || !result.invoiceId) {
        return setError(result.error ?? "Couldn't create this invoice. Please try again.");
      }
      setDraft(null);
      router.push(`${basePath}/billing/invoices/${result.invoiceId}`);
      router.refresh();
    } catch {
      setError("Couldn't create this invoice. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const subtotalCents = (draft?.lines ?? []).reduce(
    (sum, line) => sum + (parseMoney(line.price) ?? 0) * (Number(line.quantity) || 0),
    0,
  );

  return (
    <>
      <Button size="sm" onClick={() => setDraft(newDraft())}>
        <Plus className="h-4 w-4" aria-hidden="true" />
        New invoice
      </Button>

      <Modal
        open={draft !== null}
        onClose={close}
        title="New invoice"
        description="Bill a patient for items you choose."
        footer={
          <>
            <Button variant="outline" onClick={close} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={saving}>
              {saving ? "Creating…" : "Create invoice"}
            </Button>
          </>
        }
      >
        {draft && (
          <div className="flex flex-col gap-5">
            <PatientPicker value={draft.patient} onChange={(patient) => update({ patient })} />

            <div className="flex flex-col gap-3">
              <span className="text-sm font-medium text-text-primary">Items</span>
              {draft.lines.map((line, index) => (
                <fieldset key={line.key} className="rounded-[var(--radius-md)] border border-border p-3">
                  <legend className="sr-only">Item {index + 1}</legend>
                  <div className="flex items-end gap-2">
                    <Input
                      label="Description"
                      wrapperClassName="min-w-0 flex-1"
                      maxLength={200}
                      value={line.description}
                      onChange={(e) => updateLine(line.key, { description: e.target.value })}
                    />
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Remove item ${index + 1}`}
                      disabled={draft.lines.length === 1}
                      onClick={() => update({ lines: draft.lines.filter((l) => l.key !== line.key) })}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <Input
                      label="Price"
                      inputMode="decimal"
                      placeholder="0.00"
                      className="w-full"
                      value={line.price}
                      onChange={(e) => updateLine(line.key, { price: e.target.value })}
                    />
                    <Input
                      label="Quantity"
                      type="number"
                      min={1}
                      className="w-full"
                      value={line.quantity}
                      onChange={(e) => updateLine(line.key, { quantity: e.target.value })}
                    />
                    <Input
                      label="Code"
                      maxLength={20}
                      placeholder="Optional"
                      className="w-full"
                      value={line.procedureCode}
                      onChange={(e) => updateLine(line.key, { procedureCode: e.target.value })}
                    />
                    <Input
                      label="Tooth"
                      maxLength={20}
                      placeholder="Optional"
                      className="w-full"
                      value={line.tooth}
                      onChange={(e) => updateLine(line.key, { tooth: e.target.value })}
                    />
                  </div>
                </fieldset>
              ))}

              {draft.lines.length < MAX_INVOICE_LINES && (
                <div className="flex flex-wrap items-center gap-2">
                  {fees.length > 0 && (
                    <>
                      <label htmlFor={`${ids}-fee`} className="sr-only">
                        Add from the price list
                      </label>
                      <select
                        id={`${ids}-fee`}
                        value=""
                        onChange={(e) => addFee(e.target.value)}
                        className="h-10 min-w-0 flex-1 rounded-[var(--radius-md)] border border-border bg-surface px-2.5 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
                      >
                        <option value="">Add from the price list…</option>
                        {fees.map((fee) => (
                          <option key={fee.id} value={fee.id}>
                            {fee.name} ({formatCentsAsCurrency(fee.priceCents)})
                          </option>
                        ))}
                      </select>
                    </>
                  )}
                  <Button variant="outline" onClick={() => update({ lines: [...draft.lines, blankLine()] })}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Add blank item
                  </Button>
                </div>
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
                Note for the team <span className="font-normal text-text-secondary">(optional)</span>
              </label>
              <textarea
                id={`${ids}-notes`}
                rows={2}
                maxLength={INVOICE_NOTES_MAX}
                value={draft.notes}
                onChange={(e) => update({ notes: e.target.value })}
                className="w-full rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
              />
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
