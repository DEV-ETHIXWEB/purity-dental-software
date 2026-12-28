import type { InvoicePage, InvoiceStatusFilter } from "@/lib/data/billing";

/** The status filters both invoice lists offer. Void only appears once there is one. */
export function statusOptions(counts: InvoicePage["counts"]) {
  const options: { value: InvoiceStatusFilter; label: string; count: number }[] = [
    { value: "ALL", label: "All", count: counts.ALL },
    { value: "PENDING", label: "Pending", count: counts.PENDING },
    { value: "OVERDUE", label: "Overdue", count: counts.OVERDUE },
    { value: "PAID", label: "Paid", count: counts.PAID },
  ];
  if (counts.VOID > 0) options.push({ value: "VOID", label: "Void", count: counts.VOID });
  return options;
}

export function noInvoicesText(status: InvoiceStatusFilter, query: string): string {
  const kind = status === "ALL" ? "" : `${status.toLowerCase()} `;
  return query ? `No ${kind}invoices match "${query}".` : `No ${kind}invoices yet.`;
}
