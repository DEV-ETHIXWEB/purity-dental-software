import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PracticeSettingsForm } from "@/components/admin/PracticeSettingsForm";
import { PriceList } from "@/components/admin/PriceList";
import { requirePagePermission } from "@/lib/auth/require-portal";
import { allFeeItems } from "@/lib/data/fees";
import { getPracticeDetails } from "@/lib/data/organization";

export const metadata: Metadata = {
  title: "Practice",
  description: "Contact details, opening hours, tax, sign-out time and price list.",
};

export default async function AdminPracticePage() {
  const { user } = await requirePagePermission("practice.manage", ["ADMIN"]);
  const [practice, fees] = await Promise.all([
    getPracticeDetails(user.organizationId),
    allFeeItems(user.organizationId),
  ]);
  if (!practice) notFound();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-text-primary">Practice</h1>
        <p className="text-sm text-text-secondary">Settings that apply to everyone at {practice.name}.</p>
      </div>
      <PracticeSettingsForm
        settings={{
          ...practice,
          phone: practice.phone ?? "",
          email: practice.email ?? "",
          addressLine: practice.addressLine ?? "",
        }}
      />
      <PriceList
        fees={fees.map(({ id, name, procedureCode, priceCents, isActive }) => ({
          id,
          name,
          procedureCode,
          priceCents,
          isActive,
        }))}
      />
    </div>
  );
}
