import {
  TableContainer,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
} from "@/components/ui/Table";
import type { ReactNode } from "react";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import type { TreatmentPlanItem, TreatmentPlanStatus } from "@/generated/prisma/client";

const STATUS_TONE: Record<TreatmentPlanStatus, BadgeTone> = {
  PLANNED: "brand-blue",
  ACTIVE: "warning",
  COMPLETED: "success",
  DECLINED: "neutral",
};

export const PLAN_STATUS_LABEL: Record<TreatmentPlanStatus, string> = {
  PLANNED: "Planned",
  ACTIVE: "Active",
  COMPLETED: "Completed",
  DECLINED: "Declined",
};

export interface TreatmentPlanTableProps {
  items: TreatmentPlanItem[];
  /** Adds a control to each row. */
  action?: (item: TreatmentPlanItem) => ReactNode;
}

export function TreatmentPlanTable({ items, action }: TreatmentPlanTableProps) {
  if (items.length === 0) {
    return <p className="text-sm text-text-secondary">Nothing in the treatment plan yet.</p>;
  }

  return (
    <div className="@container">
      {/*
       * Table when the column it sits in is wide enough, stacked cards when not — the same split
       * `PatientsTable` and `StaffTable` use.
       *
       * The shared `Table` primitive carries `min-w-[640px]`, which is right
       * for a four-column grid but forces a sideways scroll inside a narrow
       * card. Cards carry the same four fields without it.
       *
       * Decided by THIS component's width (`@2xl`), not the viewport's: on the
       * patient Overview the plan sits in a two-fifths column that is ~400px
       * wide even on a 1440px desktop, where a viewport breakpoint kept
       * choosing the table and cropped three of its four columns.
       */}
      <TableContainer className="hidden @2xl:block">
        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Tooth / Area</TableHeaderCell>
              <TableHeaderCell>Procedure</TableHeaderCell>
              <TableHeaderCell>Status</TableHeaderCell>
              <TableHeaderCell>Check again in</TableHeaderCell>
              {action && (
                <TableHeaderCell>
                  <span className="sr-only">Actions</span>
                </TableHeaderCell>
              )}
            </TableRow>
          </TableHead>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.id}>
                <TableCell>
                  <span className="font-medium text-text-primary">{item.tooth}</span>
                  <span className="block text-xs text-text-secondary">{item.quadrant}</span>
                </TableCell>
                <TableCell className="text-text-primary">{item.procedure}</TableCell>
                <TableCell>
                  <Badge tone={STATUS_TONE[item.status]}>{PLAN_STATUS_LABEL[item.status]}</Badge>
                </TableCell>
                <TableCell className="text-text-secondary">{item.recallInterval ?? "—"}</TableCell>
                {action && <TableCell className="text-right">{action(item)}</TableCell>}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <ul className="flex flex-col gap-3 @2xl:hidden">
        {items.map((item) => (
          <li
            key={item.id}
            className="rounded-[var(--radius-lg)] border border-border bg-surface p-3 shadow-card"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-text-primary">{item.tooth}</p>
                <p className="truncate text-xs text-text-secondary">{item.quadrant}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Badge tone={STATUS_TONE[item.status]}>{PLAN_STATUS_LABEL[item.status]}</Badge>
                {action?.(item)}
              </div>
            </div>
            <p className="mt-2 text-sm text-text-primary">{item.procedure}</p>
            {item.recallInterval && (
              <p className="mt-0.5 text-xs text-text-secondary">Check again in {item.recallInterval}</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
