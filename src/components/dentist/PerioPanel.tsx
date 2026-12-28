"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { useCan } from "@/components/auth/Permissions";
import { PerioChartCard } from "@/components/dentist/PerioChartCard";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { savePerioReading } from "@/lib/actions/chart-patient";
import type { PerioChartEntry } from "@/generated/prisma/client";

export interface PerioPanelProps {
  patientId: string;
  readings: PerioChartEntry[];
  timeZone: string;
}

/** Perio readings, with adding one for people allowed to chart. */
export function PerioPanel({ patientId, readings, timeZone }: PerioPanelProps) {
  const router = useRouter();
  const mayEdit = useCan()("treatment.log");
  const [draft, setDraft] = useState<{ depth: string; bleeding: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    if (!draft || saving) return;
    if (!draft.depth.trim() || !draft.bleeding.trim()) return setError("Fill in both readings.");
    setSaving(true);
    setError(null);
    try {
      const result = await savePerioReading({
        patientId,
        avgPocketDepthMm: Number(draft.depth),
        bleedingPercent: Number(draft.bleeding),
      });
      if (!result.ok) return setError(result.error ?? "Couldn't save this reading. Please try again.");
      setDraft(null);
      router.refresh();
    } catch {
      setError("Couldn't save this reading. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {mayEdit && (
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => {
            setError(null);
            setDraft({ depth: "", bleeding: "" });
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add reading
        </Button>
      )}
      <PerioChartCard readings={readings} timeZone={timeZone} />

      <Modal
        open={draft !== null}
        onClose={() => !saving && setDraft(null)}
        title="Add a perio reading"
        description="A second reading on the same day replaces the first."
        className="max-w-md"
        footer={
          <>
            <Button variant="outline" disabled={saving} onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button disabled={saving} onClick={handleSave}>
              {saving ? "Saving…" : "Save reading"}
            </Button>
          </>
        }
      >
        {draft && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Average pocket depth (mm)"
                type="number"
                inputMode="decimal"
                min={0.5}
                max={15}
                step={0.1}
                value={draft.depth}
                onChange={(e) => setDraft({ ...draft, depth: e.target.value })}
              />
              <Input
                label="Bleeding on probing (%)"
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                value={draft.bleeding}
                onChange={(e) => setDraft({ ...draft, bleeding: e.target.value })}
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
    </div>
  );
}
