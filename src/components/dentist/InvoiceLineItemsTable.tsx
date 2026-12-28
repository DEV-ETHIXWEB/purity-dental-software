import {
  TableContainer,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
} from "@/components/ui/Table";
import { formatCentsAsCurrency } from "@/lib/billing-format";
import type { InvoiceLineItem } from "@/generated/prisma/client";

/** The procedure code, tooth and quadrant, whichever are on record. */
function secondaryValue(item: InvoiceLineItem): string {
  return [item.procedureCode, item.tooth, item.quadrant].filter(Boolean).join(" · ");
}

/** What an invoice is for. A table where there is room, stacked cards where there isn't. */
export function InvoiceLineItemsTable({ items }: { items: InvoiceLineItem[] }) {
  if (items.length === 0) {
    return <p className="text-sm text-text-secondary">No line items on this invoice.</p>;
  }

  return (
    <div className="@container">
      <TableContainer className="hidden @2xl:block">
        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Description</TableHeaderCell>
              <TableHeaderCell>Code / Tooth</TableHeaderCell>
              <TableHeaderCell>Qty</TableHeaderCell>
              <TableHeaderCell>Unit Price</TableHeaderCell>
              <TableHeaderCell>Amount</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.id}>
                <TableCell className="text-text-primary">{item.description}</TableCell>
                <TableCell className="text-text-secondary">
                  {secondaryValue(item) || "—"}
                </TableCell>
                <TableCell className="text-text-secondary">{item.quantity}</TableCell>
                <TableCell className="text-text-secondary">
                  {formatCentsAsCurrency(item.unitPriceCents)}
                </TableCell>
                <TableCell className="font-medium text-text-primary">
                  {formatCentsAsCurrency(item.unitPriceCents * item.quantity)}
                </TableCell>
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
              <p className="min-w-0 text-sm font-medium text-text-primary">{item.description}</p>
              {/* The line total leads on mobile — it is what someone reading
                  a bill on a phone is looking for. */}
              <p className="shrink-0 text-sm font-medium tabular-nums text-text-primary">
                {formatCentsAsCurrency(item.unitPriceCents * item.quantity)}
              </p>
            </div>
            {secondaryValue(item) && <p className="mt-1 text-xs text-text-secondary">{secondaryValue(item)}</p>}
            <p className="mt-0.5 text-xs text-text-secondary">
              {item.quantity} × {formatCentsAsCurrency(item.unitPriceCents)}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
