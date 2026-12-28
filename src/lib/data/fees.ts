import "server-only";
import { prisma } from "@/lib/prisma";
import type { FeeItem } from "@/generated/prisma/client";

/** A service to pick on a form. */
export type FeeOption = Pick<FeeItem, "id" | "name" | "procedureCode" | "priceCents">;

/** What the practice offers now, for logging treatment and raising invoices. */
export async function activeFeeItems(organizationId: string): Promise<FeeOption[]> {
  return prisma.feeItem.findMany({
    where: { organizationId, isActive: true },
    select: { id: true, name: true, procedureCode: true, priceCents: true },
    orderBy: { name: "asc" },
  });
}

/** The whole price list, switched-off items last, for Practice settings. */
export async function allFeeItems(organizationId: string): Promise<FeeItem[]> {
  return prisma.feeItem.findMany({
    where: { organizationId },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
  });
}
