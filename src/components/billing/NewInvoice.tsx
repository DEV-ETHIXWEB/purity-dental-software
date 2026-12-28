import { NewInvoiceModal } from "@/components/billing/NewInvoiceModal";
import { activeFeeItems } from "@/lib/data/fees";
import { getPracticeDetails } from "@/lib/data/organization";

/** The "New invoice" button and its form, with this practice's prices and tax. */
export async function NewInvoice({ organizationId, basePath }: { organizationId: string; basePath: string }) {
  const [fees, practice] = await Promise.all([
    activeFeeItems(organizationId),
    getPracticeDetails(organizationId),
  ]);
  return <NewInvoiceModal fees={fees} taxRateBps={practice?.taxRateBps ?? 0} basePath={basePath} />;
}
