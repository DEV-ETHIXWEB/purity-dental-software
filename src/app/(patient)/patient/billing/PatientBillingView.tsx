"use client";

import { useState, type ComponentType } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/Card";
import {
  BillingIconFilled,
  DocumentIconFilled,
  CreditCardIconFilled,
  DollarIconFilled,
  ToothIconFilled,
  type PurityIconProps,
} from "@/components/ui/icons/purity-icons";
import { InsuranceIcon } from "@/components/ui/icons/purity-raster-icons";
import { InvoiceCard } from "@/components/patient/InvoiceCard";
import type { PracticeContact } from "@/components/patient/ContactButtons";
import { EmptyState } from "@/components/patient/EmptyState";
import { HelpCard } from "@/components/patient/HelpCard";
import { PayBalanceModal } from "@/components/patient/PayBalanceModal";
import { BillingOverviewCard } from "@/components/patient/BillingOverviewCard";
import { formatShortDate } from "@/components/patient/formatters";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { formatCentsAsCurrency, invoiceNumber } from "@/lib/billing-format";
import type { PatientInvoice, PatientBillingOverview } from "@/lib/data/billing";
import { useClinicTimeZone } from "@/components/shell/ClinicTimeZone";

const TILE_CLASSES =
  "group flex h-full min-h-11 items-center gap-2.5 rounded-[var(--radius-lg)] border border-border p-3 text-left transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-border-strong hover:bg-surface-muted hover:shadow-card active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)] motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100";

const TILE_ICON_CLASSES =
  "h-5 w-5 shrink-0 transition-transform duration-200 ease-out group-hover:scale-110 motion-reduce:group-hover:scale-100";

function TileLabel({ children }: { children: string }) {
  return <span className="text-[13px] font-medium leading-snug text-text-primary">{children}</span>;
}

export interface PatientBillingViewProps {
  invoices: PatientInvoice[];
  /** Whether the practice takes payments online. */
  canPayOnline: boolean;
  contact: PracticeContact;
  overview: PatientBillingOverview;
}

/** Opens the PDF, which is the receipt once a bill is paid. */
function PdfLink({ invoice, label }: { invoice: PatientInvoice; label: string }) {
  return (
    <a
      href={`/api/invoices/${invoice.id}/pdf`}
      aria-label={`${label} ${invoiceNumber(invoice)} as a PDF`}
      className="touch-link rounded-[var(--radius-sm)] px-1 text-sm font-medium text-[var(--color-brand-blue-text)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
    >
      {label}
    </a>
  );
}

export function PatientBillingView({ invoices, canPayOnline, contact, overview }: PatientBillingViewProps) {
  const timeZone = useClinicTimeZone();
  const [payTarget, setPayTarget] = useState<PatientInvoice | null>(null);

  const outstanding = invoices.filter(
    (i) => i.status === "PENDING" || i.status === "OVERDUE",
  );
  const settled = invoices.filter((i) => i.status === "PAID");

  // The one due first.
  const nextPayable = [...outstanding].sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())[0];

  const tiles: { label: string; Icon: ComponentType<PurityIconProps>; href?: string; onClick?: () => void; disabled?: boolean }[] = [
    { label: "My bills", Icon: DocumentIconFilled, href: "#invoices" },
    {
      label: canPayOnline ? "Pay a bill" : "How to pay",
      Icon: CreditCardIconFilled,
      onClick: () => nextPayable && setPayTarget(nextPayable),
      disabled: !nextPayable,
    },
    { label: "Insurance info", Icon: DollarIconFilled, href: "#insurance" },
    { label: "Payment history", Icon: BillingIconFilled, href: "#history" },
  ];

  return (
    <>
      <BillingOverviewCard overview={overview} timeZone={timeZone} />

      <section aria-labelledby="quick-access" className="animate-rise-in stagger-2">
        <h2 id="quick-access" className="text-[15px] font-semibold tracking-tight text-text-primary">
          Quick access
        </h2>
        <ul className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {tiles.map(({ label, Icon, href, onClick, disabled }) => (
            <li key={label}>
              {href ? (
                <Link href={href} className={TILE_CLASSES}>
                  <Icon className={TILE_ICON_CLASSES} aria-hidden="true" />
                  <TileLabel>{label}</TileLabel>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={onClick}
                  disabled={disabled}
                  className={cn(TILE_CLASSES, "w-full disabled:pointer-events-none disabled:opacity-50")}
                >
                  <Icon className={TILE_ICON_CLASSES} aria-hidden="true" />
                  <TileLabel>{label}</TileLabel>
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section id="invoices" aria-labelledby="invoices-heading" className="animate-rise-in stagger-3 scroll-mt-4">
        <h2 id="invoices-heading" className="text-[15px] font-semibold tracking-tight text-text-primary">
          Bills to pay
        </h2>
        <div className="mt-3">
          {outstanding.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {outstanding.map((invoice) => (
                <InvoiceCard
                  key={invoice.id}
                  invoice={invoice}
                  action={
                    <>
                      <Button size="sm" className="min-h-11" onClick={() => setPayTarget(invoice)}>
                        {canPayOnline ? "Pay this bill" : "How to pay"}
                      </Button>
                      <PdfLink invoice={invoice} label="Download" />
                    </>
                  }
                />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={BillingIconFilled}
              title={invoices.length === 0 ? "No bills yet" : "Nothing to pay"}
              description={
                invoices.length === 0
                  ? "Bills from your visits will show up here."
                  : "Every bill on your account is paid."
              }
            />
          )}
        </div>
      </section>

      <section id="history" aria-labelledby="history-heading" className="animate-rise-in stagger-4 scroll-mt-4">
        <h2 id="history-heading" className="text-[15px] font-semibold tracking-tight text-text-primary">
          Payment history
        </h2>
        <Card className="mt-3 transition-shadow duration-300 ease-out hover:shadow-card-hover">
          <CardContent className="p-2">
            {settled.length > 0 ? (
              <ul className="divide-y divide-border">
                {settled.map((invoice) => (
                  <li
                    key={invoice.id}
                    className="flex items-center gap-3 px-2 py-3 transition-colors duration-200 ease-out hover:bg-surface-muted"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-muted">
                      <ToothIconFilled className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-text-primary">
                        {invoice.lineItems[0]?.description ?? "Treatment"}
                        {invoice.lineItems.length > 1 && ` and ${invoice.lineItems.length - 1} more`}
                      </p>
                      <p className="truncate text-xs text-text-secondary">
                        {invoiceNumber(invoice)} • Paid {formatShortDate(invoice.paidAt ?? invoice.issuedAt, timeZone)}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-semibold text-text-primary">
                        {formatCentsAsCurrency(invoice.totalCents)}
                      </p>
                      <PdfLink invoice={invoice} label="Receipt" />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-2 py-6 text-center text-sm text-text-secondary">
                Payments you make will be listed here.
              </p>
            )}
          </CardContent>
        </Card>
      </section>

      <section id="insurance" aria-labelledby="insurance-heading" className="animate-rise-in stagger-5 scroll-mt-4">
        <h2 id="insurance-heading" className="text-[15px] font-semibold tracking-tight text-text-primary">
          Insurance
        </h2>
        <Card className="mt-3 transition-shadow duration-300 ease-out hover:shadow-card-hover">
          <CardContent className="flex flex-col gap-3">
            {overview.insurance.provider ? (
              <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-text-secondary">Provider</dt>
                  <dd className="text-sm font-medium text-text-primary">
                    {overview.insurance.provider}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-text-secondary">Plan</dt>
                  <dd className="text-sm font-medium text-text-primary">
                    {overview.insurance.plan ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-text-secondary">Annual maximum</dt>
                  <dd className="text-sm font-medium text-text-primary">
                    {overview.insurance.annualMaxCents == null
                      ? "Not on file"
                      : formatCentsAsCurrency(overview.insurance.annualMaxCents)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-text-secondary">Used this year</dt>
                  <dd className="text-sm font-medium text-text-primary">
                    {formatCentsAsCurrency(overview.insurance.usedCents)}
                  </dd>
                </div>
              </dl>
            ) : (
              <EmptyState
                icon={InsuranceIcon}
                title="No insurance on file"
                description="Bring your insurance card to your next visit and we'll add it."
              />
            )}
          </CardContent>
        </Card>
      </section>

      <HelpCard
        title="Need help with billing?"
        text="We can answer questions about a bill or your insurance."
        contact={contact}
      />

      <PayBalanceModal
        invoice={payTarget}
        canPayOnline={canPayOnline}
        contact={contact}
        onClose={() => setPayTarget(null)}
      />
    </>
  );
}
