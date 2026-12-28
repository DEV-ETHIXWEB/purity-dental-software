"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus } from "lucide-react";
import { useCan } from "@/components/auth/Permissions";
import { PLAN_STATUS_LABEL, TreatmentPlanTable } from "@/components/dentist/TreatmentPlanTable";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { removeTreatmentPlanItem, saveTreatmentPlanItem, type ChartResult } from "@/lib/actions/treatment-plan";
import { MOUTH_AREAS, TOOTH_NUMBERS, describeTooth, quadrantOf } from "@/lib/teeth";
import type { TreatmentPlanItem, TreatmentPlanStatus } from "@/generated/prisma/client";

const FIELD =
  "h-10 w-full rounded-[var(--radius-md)] border border-border bg-surface px-2.5 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]";
const INTERVALS = ["3 months", "4 months", "6 months", "12 months"];

type Draft = Pick<TreatmentPlanItem, "procedure" | "tooth" | "status"> & { id?: string; recallInterval: string };

export interface TreatmentPlanPanelProps {
  patientId: string;
  items: TreatmentPlanItem[];
  /** Names from the price list, offered while typing. */
  procedures: string[];
}

/** The treatment plan, with adding and changing steps for people allowed to chart. */
export function TreatmentPlanPanel({ patientId, items, procedures }: TreatmentPlanPanelProps) {
  const router = useRouter();
  const ids = useId();
  const mayEdit = useCan()("treatment.log");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function open(item?: TreatmentPlanItem) {
    setError(null);
    setDraft(
      item
        ? { ...item, recallInterval: item.recallInterval ?? "" }
        : { procedure: "", tooth: "", status: "PLANNED", recallInterval: "" },
    );
  }

  async function run(action: () => Promise<ChartResult>) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const result = await action();
      if (!result.ok) return setError(result.error ?? "Something went wrong. Please try again.");
      setDraft(null);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  // Only a step that hasn't started can be taken out again.
  const savedStatus = items.find((item) => item.id === draft?.id)?.status;
  const intervals =
    draft?.recallInterval && !INTERVALS.includes(draft.recallInterval)
      ? [draft.recallInterval, ...INTERVALS]
      : INTERVALS;

  return (
    <div className="flex flex-col gap-3">
      {mayEdit && (
        <Button variant="outline" size="sm" className="self-start" onClick={() => open()}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add to plan
        </Button>
      )}
      <TreatmentPlanTable
        items={items}
        action={
          mayEdit
            ? (item) => (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Change ${item.procedure}, ${describeTooth(item)}`}
                  onClick={() => open(item)}
                >
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                </Button>
              )
            : undefined
        }
      />

      <Modal
        open={draft !== null}
        onClose={() => !saving && setDraft(null)}
        title={draft?.id ? "Change this step" : "Add to the treatment plan"}
        description="The patient sees their plan in their own account."
        className="max-w-md"
        footer={
          <>
            {savedStatus === "PLANNED" && (
              <Button
                variant="ghost"
                className="mr-auto text-error-text"
                disabled={saving}
                onClick={() => run(() => removeTreatmentPlanItem(patientId, draft!.id!))}
              >
                Remove
              </Button>
            )}
            <Button variant="outline" disabled={saving} onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button
              disabled={saving}
              onClick={() => draft && run(() => saveTreatmentPlanItem({ ...draft, patientId }))}
            >
              {saving ? "Saving…" : "Save"}
            </Button>
          </>
        }
      >
        {draft && (
          <div className="flex flex-col gap-4">
            <Input
              label="Procedure"
              list={`${ids}-procedures`}
              maxLength={120}
              value={draft.procedure}
              onChange={(e) => setDraft({ ...draft, procedure: e.target.value })}
            />
            <datalist id={`${ids}-procedures`}>
              {procedures.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${ids}-tooth`} className="text-sm font-medium text-text-primary">
                Tooth or area
              </label>
              <select
                id={`${ids}-tooth`}
                className={FIELD}
                value={draft.tooth}
                onChange={(e) => setDraft({ ...draft, tooth: e.target.value })}
              >
                <option value="">Choose…</option>
                <optgroup label="Area">
                  {MOUTH_AREAS.map((area) => (
                    <option key={area} value={area}>
                      {area}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Tooth">
                  {TOOTH_NUMBERS.map((n) => (
                    <option key={n} value={`#${n}`}>
                      #{n} · {quadrantOf(n)}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${ids}-status`} className="text-sm font-medium text-text-primary">
                  Status
                </label>
                <select
                  id={`${ids}-status`}
                  className={FIELD}
                  value={draft.status}
                  onChange={(e) => setDraft({ ...draft, status: e.target.value as TreatmentPlanStatus })}
                >
                  {Object.entries(PLAN_STATUS_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${ids}-interval`} className="text-sm font-medium text-text-primary">
                  Check again in
                </label>
                <select
                  id={`${ids}-interval`}
                  className={FIELD}
                  value={draft.recallInterval}
                  onChange={(e) => setDraft({ ...draft, recallInterval: e.target.value })}
                >
                  <option value="">Not set</option>
                  {intervals.map((interval) => (
                    <option key={interval} value={interval}>
                      {interval}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {error && (
              <p role="alert" className="text-sm text-error-text">
                {error}
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
