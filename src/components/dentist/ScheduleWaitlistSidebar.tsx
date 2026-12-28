"use client";

import { GripVertical } from "lucide-react";
import { cn } from "@/lib/cn";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { patientFullName } from "@/lib/patient-format";
import type { WaitlistEntryWithPatient } from "@/lib/data/waitlist";
import { writeDragPayload } from "@/components/dentist/schedule-dnd";

export interface ScheduleWaitlistSidebarProps {
  entries: WaitlistEntryWithPatient[];
  /** A booking is being saved. */
  busy?: boolean;
  /** Opens the booking window for this patient. */
  onBook?: (entry: WaitlistEntryWithPatient) => void;
}

const STAGGER = ["stagger-0", "stagger-1", "stagger-2", "stagger-3", "stagger-4", "stagger-5", "stagger-6", "stagger-7"];

/**
 * Patients waiting for a time. An entry can be dragged onto an open hour, or
 * booked with its button, which also works by touch and from a keyboard.
 */
export function ScheduleWaitlistSidebar({ entries, busy = false, onBook }: ScheduleWaitlistSidebarProps) {
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text-primary">Open Time / ASAP</h2>
        {entries.length > 0 && (
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-info-bg px-1.5 text-xs font-semibold text-[var(--color-brand-blue-text)]">
            {entries.length}
          </span>
        )}
      </div>
      {entries.length === 0 ? (
        <p className="text-sm text-text-secondary">No patients waiting for an opening.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {entries.map((entry, i) => {
            const name = patientFullName(entry.patient);
            // `onBook` is only supplied to someone who may book (`schedule.manage`),
            // and a drag with nothing to accept it is a grab cursor that goes nowhere.
            const canDrag = Boolean(onBook);
            return (
              <li
                key={entry.id}
                draggable={canDrag}
                // The waitlist entry id, not the patient id: the drop target
                // books this specific request, and the action re-reads the
                // patient from the entry rather than trusting the wire.
                onDragStart={(e) => writeDragPayload(e.dataTransfer, { kind: "waitlist", id: entry.id })}
                className={cn(
                  "animate-rise-in group/entry rounded-[var(--radius-md)] border border-border bg-surface p-3 shadow-card",
                  canDrag && "cursor-grab active:cursor-grabbing",
                  "transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-border-strong hover:shadow-card-hover motion-reduce:hover:translate-y-0",
                  STAGGER[i] ?? "stagger-7",
                )}
              >
                <div className="flex min-w-0 items-center gap-3">
                  {canDrag && (
                    <GripVertical
                      className="h-4 w-4 shrink-0 text-text-secondary/50 transition-colors duration-200 ease-out group-hover/entry:text-text-secondary"
                      aria-hidden="true"
                    />
                  )}
                  <Avatar name={name} src={entry.patient.photoUrl} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-text-primary [overflow-wrap:anywhere]">{name}</p>
                    <p className="text-xs text-text-secondary">{entry.requestedProcedure}</p>
                  </div>
                </div>
                <div className="mt-2 flex flex-col gap-2">
                  <Badge tone="warning" className="self-start">{entry.reason}</Badge>
                  {onBook && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => onBook(entry)}
                      aria-label={`Book ${name}`}
                      className="w-full justify-center"
                    >
                      Book
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
