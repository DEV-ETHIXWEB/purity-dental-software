import Link from "next/link";
import {
  TableContainer,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
} from "@/components/ui/Table";
import { ListSearch } from "@/components/ui/ListSearch";
import { Pager, StatusChips } from "@/components/ui/ListFilters";
import { InvoiceRowActions } from "@/components/billing/InvoiceRowActions";
import { InvoiceStatusBadge } from "@/components/dentist/InvoiceStatusBadge";
import { formatCentsAsCurrency, invoiceNumber } from "@/lib/billing-format";
import { formatClinicDate } from "@/lib/datetime";
import { noInvoicesText, statusOptions } from "@/lib/invoice-filters";
import { patientFullName } from "@/lib/patient-format";
import type { InvoicePage } from "@/lib/data/billing";

export interface InvoicesTableProps {
  list: InvoicePage;
  /** Portal route prefix for the invoice links, e.g. "/hygienist". */
  basePath: string;
  timeZone: string;
}

const LINK =
  "rounded-[var(--radius-sm)] font-medium text-text-primary hover:text-[var(--color-brand-blue-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]";

/** The invoice list. Searching, filtering and paging happen on the server, through the address. */
export function InvoicesTable({ list, basePath, timeZone }: InvoicesTableProps) {
  const { invoices, counts, query, status, page, pageCount } = list;

  return (
    <div className="flex flex-col gap-4">
      <ListSearch
        label="Search invoices"
        placeholder="Search by patient or invoice number…"
        query={query}
        resultText={`${counts[status]} ${counts[status] === 1 ? "invoice" : "invoices"} found`}
      />
      <StatusChips label="Filter invoices by status" current={status} options={statusOptions(counts)} />

      {invoices.length > 0 && (
        <TableContainer className="hidden md:block">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Invoice</TableHeaderCell>
                <TableHeaderCell>Date</TableHeaderCell>
                <TableHeaderCell>Patient</TableHeaderCell>
                <TableHeaderCell>Amount</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>
                  <span className="sr-only">Actions</span>
                </TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {invoices.map((invoice) => (
                <TableRow key={invoice.id}>
                  <TableCell>
                    <Link href={`${basePath}/billing/invoices/${invoice.id}`} className={LINK}>
                      {invoiceNumber(invoice)}
                    </Link>
                  </TableCell>
                  <TableCell className="text-text-secondary">
                    {formatClinicDate(invoice.issuedAt, timeZone)}
                  </TableCell>
                  <TableCell className="text-text-primary">{patientFullName(invoice.patient)}</TableCell>
                  <TableCell className="font-medium tabular-nums text-text-primary">
                    {formatCentsAsCurrency(invoice.totalCents)}
                  </TableCell>
                  <TableCell>
                    <InvoiceStatusBadge status={invoice.status} />
                  </TableCell>
                  <TableCell className="h-14 py-1">
                    <InvoiceRowActions invoice={invoice} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <ul className="flex flex-col gap-3 md:hidden">
        {invoices.map((invoice) => (
          <li key={invoice.id} className="rounded-[var(--radius-lg)] border border-border bg-surface p-3 shadow-card">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link href={`${basePath}/billing/invoices/${invoice.id}`} className={`touch-link text-sm ${LINK}`}>
                  {invoiceNumber(invoice)}
                </Link>
                <p className="text-xs text-text-secondary [overflow-wrap:anywhere]">
                  {patientFullName(invoice.patient)}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-medium tabular-nums text-text-primary">
                  {formatCentsAsCurrency(invoice.totalCents)}
                </p>
                <p className="text-xs text-text-secondary">{formatClinicDate(invoice.issuedAt, timeZone)}</p>
              </div>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <InvoiceStatusBadge status={invoice.status} />
              <InvoiceRowActions invoice={invoice} />
            </div>
          </li>
        ))}
      </ul>

      {invoices.length === 0 && (
        <p className="py-8 text-center text-sm text-text-secondary">{noInvoicesText(status, query)}</p>
      )}

      <Pager page={page} pageCount={pageCount} />
    </div>
  );
}
