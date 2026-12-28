import type { Metadata } from "next";
import { InvoicesTable } from "@/components/billing/InvoicesTable";
import { NewInvoice } from "@/components/billing/NewInvoice";
import { requirePagePermission } from "@/lib/auth/require-portal";
import { findInvoices } from "@/lib/data/billing";
import { clinicTimeZone } from "@/lib/data/organization";

export const metadata: Metadata = {
  title: "Invoices",
  description: "Browse, filter, and manage patient invoices.",
};

export default async function HygienistInvoicesPage({ searchParams }: PageProps<"/hygienist/billing/invoices">) {
  const { user } = await requirePagePermission("billing.view", ["HYGIENIST", "ADMIN"]);
  const [list, timeZone] = await Promise.all([
    findInvoices(user.organizationId, await searchParams),
    clinicTimeZone(user.organizationId),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-text-primary">Invoices</h1>
          <p className="text-sm text-text-secondary">Track what patients have paid and still owe.</p>
        </div>
        <NewInvoice organizationId={user.organizationId} basePath="/hygienist" />
      </div>
      <InvoicesTable list={list} basePath="/hygienist" timeZone={timeZone} />
    </div>
  );
}
