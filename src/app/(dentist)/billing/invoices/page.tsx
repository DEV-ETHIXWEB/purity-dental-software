import { redirect } from "next/navigation";
import { requirePagePermission } from "@/lib/auth/require-portal";
import { recentInvoices } from "@/lib/data/billing";

/** Opens the newest invoice, so the pane beside the list always shows something. */
export default async function InvoicesIndexPage() {
  const { user } = await requirePagePermission("billing.view", ["DENTIST", "ADMIN"]);
  const [newest] = await recentInvoices(user.organizationId, 1);
  if (newest) redirect(`/billing/invoices/${newest.id}`);

  return (
    <div className="flex h-full min-h-[300px] flex-col items-center justify-center gap-1 text-center">
      <p className="text-sm font-medium text-text-primary">No invoices yet</p>
      <p className="text-sm text-text-secondary">They appear here once treatment is logged or you create one.</p>
    </div>
  );
}
