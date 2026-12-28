import type { ReactNode } from "react";
import { InvoicesListPanel } from "@/components/billing/InvoicesListPanel";
import { NewInvoice } from "@/components/billing/NewInvoice";
import { requirePagePermission } from "@/lib/auth/require-portal";
import { findInvoices } from "@/lib/data/billing";

export const metadata = {
  title: "Invoices",
  description: "Browse, filter, and manage patient invoices.",
};

/** The invoice list beside the open invoice. A layout, so the list stays put while the invoice changes. */
export default async function InvoicesLayout({ children }: { children: ReactNode }) {
  const { user } = await requirePagePermission("billing.view", ["DENTIST", "ADMIN"]);
  const initial = await findInvoices(user.organizationId, {});

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-text-primary">Invoices</h1>
        <p className="text-sm text-text-secondary">Manage and track patient billing.</p>
      </div>

      {/* `minmax(0, 1fr)`: a bare `1fr` won't shrink below its content, so a wide invoice pushed past the card. */}
      <div className="grid grid-cols-1 divide-y divide-border overflow-hidden rounded-[var(--radius-xl)] border border-border bg-surface md:min-h-[600px] md:grid-cols-[300px_minmax(0,1fr)] md:divide-x md:divide-y-0 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div className="min-w-0">
          <InvoicesListPanel
            initial={initial}
            action={<NewInvoice organizationId={user.organizationId} basePath="" />}
          />
        </div>
        <div className="min-w-0 p-4 sm:p-6">{children}</div>
      </div>
    </div>
  );
}
