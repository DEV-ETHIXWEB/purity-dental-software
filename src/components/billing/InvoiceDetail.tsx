import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InvoiceActions } from "@/components/billing/InvoiceActions";
import { InvoiceTotals } from "@/components/billing/InvoiceTotals";
import { InvoiceLineItemsTable } from "@/components/dentist/InvoiceLineItemsTable";
import { InvoiceStatusBadge } from "@/components/dentist/InvoiceStatusBadge";
import { Avatar } from "@/components/ui/Avatar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { requirePagePermission } from "@/lib/auth/require-portal";
import { invoiceNumber } from "@/lib/billing-format";
import { getInvoiceById } from "@/lib/data/billing";
import { clinicTimeZone } from "@/lib/data/organization";
import { formatCalendarDate, formatClinicDate } from "@/lib/datetime";
import { PAYMENT_METHOD_LABEL, subtotalOf } from "@/lib/invoice-rules";
import { patientFullName } from "@/lib/patient-format";
import type { UserRole } from "@/generated/prisma/client";

export interface InvoiceDetailProps {
  invoiceId: string;
  /** Whose portal this is. */
  role: UserRole;
  /** That portal's route prefix, e.g. "/hygienist". Empty for the dentist's. */
  basePath: string;
  /** "h2" where the page around it already has a main heading. */
  heading?: "h1" | "h2";
}

export async function invoiceMetadata({
  invoiceId,
  role,
}: Pick<InvoiceDetailProps, "invoiceId" | "role">): Promise<Metadata> {
  const { user } = await requirePagePermission("billing.view", [role, "ADMIN"]);
  const invoice = await getInvoiceById(user.organizationId, invoiceId);
  return { title: invoice ? invoiceNumber(invoice) : "Invoice not found" };
}

/** One invoice, the same in every staff portal. */
export async function InvoiceDetail({ invoiceId, role, basePath, heading: Heading = "h1" }: InvoiceDetailProps) {
  const { user } = await requirePagePermission("billing.view", [role, "ADMIN"]);
  const [invoice, timeZone] = await Promise.all([
    getInvoiceById(user.organizationId, invoiceId),
    clinicTimeZone(user.organizationId),
  ]);
  if (!invoice) notFound();

  const { patient, provider } = invoice;
  const name = patientFullName(patient);
  const isPaid = invoice.status === "PAID";

  return (
    // Lays itself out from its own width: it is a full page in one portal and a side pane in another.
    <div className="@container flex flex-col gap-6">
      <div className="flex flex-col gap-4 @xl:flex-row @xl:items-start @xl:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={name} src={patient.photoUrl} size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Heading className="whitespace-nowrap text-xl font-semibold text-text-primary">
                {invoiceNumber(invoice)}
              </Heading>
              <InvoiceStatusBadge status={invoice.status} />
            </div>
            <p className="text-sm text-text-secondary">
              <Link
                href={`${basePath}/patients/${patient.id}`}
                className="touch-link rounded-[var(--radius-sm)] font-medium text-text-primary hover:text-[var(--color-brand-blue-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
              >
                {name}
              </Link>{" "}
              · Born {formatCalendarDate(patient.dateOfBirth)}
            </p>
            {provider && <p className="text-sm text-text-secondary">Provider: {provider.name}</p>}
          </div>
        </div>
        <InvoiceActions
          invoice={{
            id: invoice.id,
            invoiceSeq: invoice.invoiceSeq,
            status: invoice.status,
            totalCents: invoice.totalCents,
            onlinePaymentId: invoice.onlinePaymentId,
          }}
        />
      </div>

      <div className="grid grid-cols-1 items-start gap-6 @4xl:grid-cols-3">
        <Card className="min-w-0 @4xl:col-span-2">
          <CardHeader>
            <CardTitle>Items</CardTitle>
          </CardHeader>
          <CardContent>
            <InvoiceLineItemsTable items={invoice.lineItems} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Summary</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            <dl className="flex flex-col gap-2 border-b border-border pb-3">
              <SummaryLine label="Issued" value={formatClinicDate(invoice.issuedAt, timeZone)} />
              {isPaid && invoice.paidAt ? (
                <SummaryLine label="Paid" value={formatClinicDate(invoice.paidAt, timeZone)} />
              ) : (
                <SummaryLine label="Due" value={formatClinicDate(invoice.dueAt, timeZone)} />
              )}
              {invoice.paymentMethod && (
                <SummaryLine label="Paid by" value={PAYMENT_METHOD_LABEL[invoice.paymentMethod]} />
              )}
            </dl>
            <InvoiceTotals
              totals={{ ...invoice, subtotalCents: subtotalOf(invoice.lineItems) }}
              totalLabel={isPaid ? "Paid" : invoice.status === "VOID" ? "Total" : "Total due"}
            />
            {isPaid && invoice.onlinePaymentId && (
              <p className="text-xs text-text-secondary">Paid online. Give refunds from your Stripe account.</p>
            )}
            {invoice.notes && (
              <div className="border-t border-border pt-3">
                <p className="text-xs font-medium text-text-secondary">Team note, not shown to the patient</p>
                <p className="mt-1 whitespace-pre-wrap text-text-primary [overflow-wrap:anywhere]">{invoice.notes}</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function SummaryLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-text-secondary">{label}</dt>
      <dd className="whitespace-nowrap text-text-primary">{value}</dd>
    </div>
  );
}
