"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useCan } from "@/components/auth/Permissions";
import { Button } from "@/components/ui/Button";
import { addClinicalNote } from "@/lib/actions/chart-patient";
import { CLINICAL_NOTE_MAX } from "@/lib/clinical-notes";
import { formatClinicDateTime } from "@/lib/datetime";
import type { ClinicalNoteWithAuthor } from "@/lib/data/treatment";

export interface ClinicalNotesPanelProps {
  patientId: string;
  notes: ClinicalNoteWithAuthor[];
  timeZone: string;
}

/** What clinicians have written about this patient. Added to, never edited. */
export function ClinicalNotesPanel({ patientId, notes, timeZone }: ClinicalNotesPanelProps) {
  const router = useRouter();
  const id = useId();
  const mayWrite = useCan()("treatment.log");
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const result = await addClinicalNote(patientId, text);
      if (!result.ok) return setError(result.error ?? "Couldn't save this note. Please try again.");
      setText("");
      router.refresh();
    } catch {
      setError("Couldn't save this note. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      {mayWrite && (
        <div className="flex flex-col gap-2">
          <label htmlFor={id} className="text-sm font-medium text-text-primary">
            Add a note
          </label>
          <textarea
            id={id}
            rows={3}
            maxLength={CLINICAL_NOTE_MAX}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-describedby={`${id}-hint`}
            className="w-full rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p id={`${id}-hint`} className="text-xs text-text-secondary">
              Patients can&apos;t see these. A saved note can&apos;t be changed.
            </p>
            <Button size="sm" disabled={saving || !text.trim()} onClick={handleSave}>
              {saving ? "Saving…" : "Save note"}
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-sm text-error-text">
              {error}
            </p>
          )}
        </div>
      )}

      {notes.length === 0 ? (
        <p className="text-sm text-text-secondary">No clinical notes yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {notes.map((note) => (
            <li key={note.id} className="py-3 first:pt-0">
              <p className="text-xs text-text-secondary">
                <span className="font-medium text-text-primary">{note.author?.name ?? "Former staff member"}</span> ·{" "}
                {formatClinicDateTime(new Date(note.createdAt), timeZone)}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-text-primary [overflow-wrap:anywhere]">{note.body}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
