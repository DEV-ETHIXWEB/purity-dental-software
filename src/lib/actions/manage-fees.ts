"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth/authorize";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { MAX_UNIT_PRICE_CENTS } from "@/lib/invoice-rules";
import { reportFailure } from "@/lib/report-failure";

interface FeeResult {
  ok: boolean;
  error?: string;
}

/** Adds a service to the price list, or changes one. Bills already sent keep their price. */
export async function saveFeeItem(params: {
  id?: string;
  name: string;
  procedureCode?: string;
  priceCents: number;
}): Promise<FeeResult> {
  try {
    const session = await requirePermission("practice.manage");
    const { organizationId } = session.user;

    const name = params.name.trim();
    const procedureCode = params.procedureCode?.trim() || null;
    if (!name || name.length > 120) return { ok: false, error: "Enter a name of up to 120 characters." };
    if (procedureCode && procedureCode.length > 20) {
      return { ok: false, error: "Keep the code under 20 characters." };
    }
    if (
      !Number.isInteger(params.priceCents) ||
      params.priceCents < 0 ||
      params.priceCents > MAX_UNIT_PRICE_CENTS
    ) {
      return { ok: false, error: "Enter a price of $0.00 or more." };
    }

    const twin = await prisma.feeItem.findFirst({
      where: {
        organizationId,
        isActive: true,
        name: { equals: name, mode: "insensitive" },
        ...(params.id ? { id: { not: params.id } } : {}),
      },
      select: { id: true },
    });
    if (twin) return { ok: false, error: `"${name}" is already on the price list.` };

    const data = { name, procedureCode, priceCents: params.priceCents };
    let id = params.id;
    if (id) {
      const { count } = await prisma.feeItem.updateMany({ where: { id, organizationId }, data });
      if (count === 0) return { ok: false, error: "That service is no longer on the list." };
    } else {
      id = (await prisma.feeItem.create({ data: { ...data, organizationId }, select: { id: true } })).id;
    }

    await writeAuditLog({
      organizationId,
      actorUserId: session.user.id,
      action: params.id ? "fee.updated" : "fee.created",
      resourceType: "FeeItem",
      resourceId: id,
      metadata: { name, priceCents: params.priceCents },
    });
    revalidatePath("/admin/practice");
    return { ok: true };
  } catch (error) {
    reportFailure("saveFeeItem", error);
    return { ok: false, error: "Couldn't save this service. Please try again." };
  }
}

/** Takes a service off the list, or puts it back. */
export async function setFeeItemActive(id: string, isActive: boolean): Promise<FeeResult> {
  try {
    const session = await requirePermission("practice.manage");
    const { organizationId } = session.user;
    const { count } = await prisma.feeItem.updateMany({
      where: { id, organizationId },
      data: { isActive: isActive === true },
    });
    if (count === 0) return { ok: false, error: "That service is no longer on the list." };

    await writeAuditLog({
      organizationId,
      actorUserId: session.user.id,
      action: isActive ? "fee.restored" : "fee.removed",
      resourceType: "FeeItem",
      resourceId: id,
    });
    revalidatePath("/admin/practice");
    return { ok: true };
  } catch (error) {
    reportFailure("setFeeItemActive", error);
    return { ok: false, error: "Couldn't update this service. Please try again." };
  }
}
