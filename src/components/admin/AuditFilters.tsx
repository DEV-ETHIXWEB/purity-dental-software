"use client";

import { useId, useState, type FormEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import type { AuditPage } from "@/lib/data/audit";

export interface AuditFiltersProps {
  actors: { id: string; name: string }[];
  filters: AuditPage["filters"];
}

const EMPTY = { q: "", actor: "", from: "", to: "" };

/** Filters the activity log. They live in the address, so a view can be bookmarked. */
export function AuditFilters({ actors, filters }: AuditFiltersProps) {
  const router = useRouter();
  const pathname = usePathname();
  const actorId = useId();
  const [values, setValues] = useState(filters);

  function apply(next: AuditPage["filters"]) {
    setValues(next);
    const used = Object.entries(next).filter(([, value]) => value.trim());
    const query = new URLSearchParams(used).toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    apply(values);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-3">
      <Input
        label="Search"
        type="search"
        wrapperClassName="w-full sm:w-64"
        placeholder="Patient, staff or action"
        value={values.q}
        onChange={(e) => setValues({ ...values, q: e.target.value })}
      />
      <div className="flex w-full flex-col gap-1.5 sm:w-48">
        <label htmlFor={actorId} className="text-sm font-medium text-text-primary">
          Done by
        </label>
        <select
          id={actorId}
          value={values.actor}
          onChange={(e) => setValues({ ...values, actor: e.target.value })}
          className="h-10 w-full rounded-[var(--radius-md)] border border-border bg-surface px-3 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
        >
          <option value="">Anyone</option>
          {actors.map((actor) => (
            <option key={actor.id} value={actor.id}>
              {actor.name}
            </option>
          ))}
        </select>
      </div>
      <Input
        label="From"
        type="date"
        wrapperClassName="flex-1 sm:flex-none"
        value={values.from}
        onChange={(e) => setValues({ ...values, from: e.target.value })}
      />
      <Input
        label="To"
        type="date"
        wrapperClassName="flex-1 sm:flex-none"
        value={values.to}
        onChange={(e) => setValues({ ...values, to: e.target.value })}
      />
      <div className="flex gap-2">
        <Button type="submit" variant="secondary">
          Search
        </Button>
        {Object.values(filters).some(Boolean) && (
          <Button type="button" variant="ghost" onClick={() => apply(EMPTY)}>
            Clear
          </Button>
        )}
      </div>
    </form>
  );
}
