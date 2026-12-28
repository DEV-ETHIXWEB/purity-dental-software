"use client";

import { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { searchPatients } from "@/lib/actions/search-patients";
import { formatCalendarDate } from "@/lib/datetime";
import type { PatientOption } from "@/lib/data/patients";

export interface PatientPickerProps {
  value: PatientOption | null;
  onChange: (patient: PatientOption | null) => void;
}

/** Wait this long after the last key before searching. */
const TYPING_PAUSE_MS = 200;

/**
 * Finds a patient by typing part of their name, email or phone. Each result
 * shows the date of birth, so two patients with the same name can't be mixed
 * up, and the server does the searching, so it stays quick with thousands.
 */
export function PatientPicker({ value, onChange }: PatientPickerProps) {
  const ids = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PatientOption[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!open) return;
    let stale = false;
    const timer = window.setTimeout(async () => {
      try {
        const found = await searchPatients(query);
        if (stale) return;
        setResults(found);
        setActive(0);
        setFailed(false);
      } catch {
        if (!stale) setFailed(true);
      }
    }, TYPING_PAUSE_MS);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [query, open]);

  function choose(patient: PatientOption) {
    onChange(patient);
    setOpen(false);
    setQuery("");
  }

  if (value) {
    return (
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-text-primary">Patient</span>
        <div className="flex min-h-10 items-center justify-between gap-2 rounded-[var(--radius-md)] border border-border bg-surface-muted px-2.5 py-1.5">
          <PatientLine patient={value} />
          <button
            type="button"
            onClick={() => {
              onChange(null);
              setOpen(true);
              window.setTimeout(() => inputRef.current?.focus(), 0);
            }}
            aria-label={`Change patient, now ${value.name}`}
            className="flex h-7 min-h-11 w-7 min-w-11 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-text-secondary hover:bg-surface hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)] sm:min-h-0 sm:min-w-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  const listId = `${ids}-list`;
  const shown = results ?? [];
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${ids}-input`} className="text-sm font-medium text-text-primary">
        Patient
      </label>
      <input
        ref={inputRef}
        id={`${ids}-input`}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[active] ? `${ids}-${shown[active].id}` : undefined}
        autoComplete="off"
        placeholder="Type a name, phone or email"
        value={query}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            const step = e.key === "ArrowDown" ? 1 : -1;
            setActive((i) => (shown.length ? (i + step + shown.length) % shown.length : 0));
          } else if (e.key === "Enter" && open && shown[active]) {
            e.preventDefault();
            choose(shown[active]);
          } else if (e.key === "Escape" && open) {
            // Closes the list first; a second press closes the window.
            e.stopPropagation();
            setOpen(false);
          }
        }}
        className="h-10 w-full rounded-[var(--radius-md)] border border-border bg-surface px-2.5 text-sm text-text-primary placeholder:text-text-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
      />
      {open && (
        // In the page flow, not floating: a floating list gets cut off by the window it sits in.
        <ul
          id={listId}
          role="listbox"
          aria-label="Matching patients"
          className="max-h-56 overflow-y-auto rounded-[var(--radius-md)] border border-border bg-surface py-1"
        >
          {shown.map((patient, i) => (
            <li
              key={patient.id}
              id={`${ids}-${patient.id}`}
              role="option"
              aria-selected={i === active}
              // Before the field loses focus and the list closes.
              onPointerDown={(e) => {
                e.preventDefault();
                choose(patient);
              }}
              onPointerEnter={() => setActive(i)}
              className={cn("cursor-pointer px-2.5 py-2", i === active && "bg-surface-muted")}
            >
              <PatientLine patient={patient} />
            </li>
          ))}
          {shown.length === 0 && (
            <li role="option" aria-disabled="true" aria-selected={false} className="px-2.5 py-2 text-sm text-text-secondary">
              {failed ? "Couldn't search. Please try again." : results ? "No patient matches." : "Searching…"}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

function PatientLine({ patient }: { patient: PatientOption }) {
  return (
    <span className="block min-w-0">
      <span className="block text-sm font-medium text-text-primary [overflow-wrap:anywhere]">{patient.name}</span>
      <span className="block text-xs text-text-secondary">
        Born {formatCalendarDate(new Date(patient.dateOfBirth))}
        {patient.phone ? ` · ${patient.phone}` : ""}
      </span>
    </span>
  );
}
