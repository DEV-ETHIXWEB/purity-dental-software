import type { Metadata } from "next";
import { AlertTriangle, CheckCircle2, Wallet } from "lucide-react";
import { InvoicesTable } from "@/components/billing/InvoicesTable";
import { NewInvoice } from "@/components/billing/NewInvoice";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/Card";
import { StatStrip } from "@/components/ui/StatStrip";
import { requirePagePermission } from "@/lib/auth/require-portal";
import { billingSummary, findInvoices } from "@/lib/data/billing";
import { formatCentsAsCurrency } from "@/lib/billing-format";
import { clinicTimeZone } from "@/lib/data/organization";

export const metadata: Metadata = {
  title: "Billing",
  description: "Outstanding invoices and quick payment collection actions.",
};

export default async function ReceptionistBillingPage({ searchParams }: PageProps<"/receptionist/billing">) {
  const { user } = await requirePagePermission("billing.view", ["RECEPTIONIST", "ADMIN"]);
  const { organizationId } = user;
  const [summary, list, timeZone] = await Promise.all([
    billingSummary(organizationId),
    findInvoices(organizationId, await searchParams),
    clinicTimeZone(organizationId),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-text-primary">Billing</h1>
          <p className="text-sm text-text-secondary">Take payments and send reminders for unpaid invoices.</p>
        </div>
        <NewInvoice organizationId={organizationId} basePath="/receptionist" />
      </div>

      <StatStrip
        items={[
          {
            label: "Outstanding",
            value: formatCentsAsCurrency(summary.outstanding.value),
            icon: Wallet,
            tone: summary.outstanding.value > 0 ? "warning" : "default",
          },
          {
            label: "Overdue",
            value: formatCentsAsCurrency(summary.overdue.value),
            icon: AlertTriangle,
            tone: summary.overdue.value > 0 ? "error" : "default",
          },
          {
            label: "Collected this month",
            value: formatCentsAsCurrency(summary.collectedThisMonth.value),
            icon: CheckCircle2,
          },
        ]}
      />

      <Card>
        <CardHeader>
          <CardTitle>Invoices</CardTitle>
        </CardHeader>
        <CardContent>
          <InvoicesTable list={list} basePath="/receptionist" timeZone={timeZone} />
        </CardContent>
      </Card>
    </div>
  );
}
