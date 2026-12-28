"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Loader2, MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { useCan } from "@/components/auth/Permissions";
import { useClinicTimeZone } from "@/components/shell/ClinicTimeZone";
import { attempt } from "@/lib/attempt";
import { setAppointmentStatus } from "@/lib/actions/set-appointment-status";
import { isClosedVisit, statusSteps, type StatusStep } from "@/lib/appointment-status";
import { patientFullName } from "@/lib/patient-format";
import type { AppointmentWithPatient } from "@/lib/data/appointments";

export interface VisitActionsProps {
  appointment: AppointmentWithPatient;
  /** Opens the "move visit" window. Left out where moving isn't offered. */
  onMove?: (appointment: AppointmentWithPatient) => void;
  /** Called with the outcome, for the board's status line. */
  onResult?: (notice: { text: string; tone: "success" | "error" }) => void;
}

const ITEM_CLASSES =
  "flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm text-text-primary transition-colors hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-brand-blue)] sm:min-h-0";

/**
 * Moves one visit along: the usual next step as a button, everything else in a
 * menu. Cancelling asks once more, because the patient is told about it.
 */
export function VisitActions({ appointment, onMove, onResult }: VisitActionsProps) {
  const router = useRouter();
  const timeZone = useClinicTimeZone();
  const can = useCan();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    function close() {
      setOpen(false);
      setConfirming(false);
    }
    function handlePointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) close();
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
      triggerRef.current?.focus();
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (!can("schedule.manage")) return null;

  const steps = statusSteps(appointment, timeZone);
  const next = steps.find((step) => !step.undo && step.to !== "CANCELLED" && step.to !== "NO_SHOW");
  const rest = steps.filter((step) => step !== next);
  const mayMove = onMove && !isClosedVisit(appointment.status) && appointment.status !== "IN_PROGRESS";
  if (steps.length === 0 && !mayMove) return null;

  const name = patientFullName(appointment.patient);

  async function apply(step: StatusStep) {
    if (step.to === "CANCELLED" && !confirming) {
      setConfirming(true);
      return;
    }
    setOpen(false);
    setConfirming(false);
    setBusy(true);
    const result = await attempt(setAppointmentStatus({ appointmentId: appointment.id, to: step.to }));
    setBusy(false);
    onResult?.(
      result.ok
        ? { text: `${name}: ${step.label.toLowerCase()} saved.`, tone: "success" }
        : { text: result.error ?? "Couldn't update this visit.", tone: "error" },
    );
    router.refresh();
  }

  return (
    <div ref={containerRef} className="relative flex items-center gap-1">
      {next && (
        <Button size="sm" variant="outline" disabled={busy} onClick={() => apply(next)} aria-label={`${next.label}: ${name}`}>
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          {next.label}
        </Button>
      )}
      {(rest.length > 0 || mayMove) && (
        <button
          ref={triggerRef}
          type="button"
          disabled={busy}
          onClick={() => {
            setOpen((v) => !v);
            setConfirming(false);
          }}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          aria-label={`More actions for ${name}`}
          className={cn(
            "flex h-8 min-h-11 w-8 min-w-11 items-center justify-center rounded-[var(--radius-md)] text-text-secondary transition-colors hover:bg-surface hover:text-text-primary sm:min-h-0 sm:min-w-0",
            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]",
            open && "bg-surface text-text-primary",
          )}
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>
      )}

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={`Actions for ${name}`}
          className="animate-scale-in absolute right-0 top-full z-30 mt-1 w-56 origin-top-right overflow-hidden rounded-[var(--radius-lg)] border border-border bg-surface py-1 shadow-popover"
        >
          {mayMove && (
            <button
              type="button"
              role="menuitem"
              className={ITEM_CLASSES}
              onClick={() => {
                setOpen(false);
                onMove(appointment);
              }}
            >
              <CalendarClock className="h-4 w-4 text-text-secondary" aria-hidden="true" />
              Move or reassign
            </button>
          )}
          {rest.map((step) => (
            <button
              key={step.to}
              type="button"
              role="menuitem"
              className={cn(ITEM_CLASSES, step.to === "CANCELLED" && "text-error-text")}
              onClick={() => apply(step)}
            >
              {step.to === "CANCELLED" && confirming ? "Yes, cancel this visit" : step.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
