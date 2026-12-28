"use server";

import { requirePermission } from "@/lib/auth/authorize";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { prisma } from "@/lib/prisma";
import { revalidatePatient } from "@/lib/revalidate";
import { MOUTH_AREAS, quadrantOf, toothNumber } from "@/lib/teeth";
import type { TreatmentPlanStatus } from "@/generated/prisma/client";
import { reportFailure } from "@/lib/report-failure";

export interface ChartResult {
  ok: boolean;
  error?: string;
}

const STATUSES: readonly TreatmentPlanStatus[] = ["PLANNED", "ACTIVE", "COMPLETED", "DECLINED"];

/** Adds a step to a patient's treatment plan, or changes one. */
export async function saveTreatmentPlanItem(params: {
  patientId: string;
  id?: string;
  procedure: string;
  /** "#14", or an area such as "Full mouth". */
  tooth: string;
  status: TreatmentPlanStatus;
  recallInterval: string;
}): Promise<ChartResult> {
  try {
    const { user } = await requirePermission("treatment.log");
    const { organizationId } = user;

    const procedure = params.procedure.trim();
    if (!procedure || procedure.length > 120) {
      return { ok: false, error: "Enter the procedure, in up to 120 characters." };
    }
    const number = toothNumber(params.tooth);
    if (number === null && !MOUTH_AREAS.some((area) => area === params.tooth)) {
      return { ok: false, error: "Choose the tooth or area." };
    }
    if (!STATUSES.includes(params.status)) return { ok: false, error: "Choose a status." };

    const patient = await prisma.patient.findFirst({
      where: { id: params.patientId, organizationId },
      select: { id: true },
    });
    if (!patient) return { ok: false, error: "Patient not found." };

    const data = {
      procedure,
      tooth: number === null ? params.tooth : `#${number}`,
      quadrant: number === null ? "" : quadrantOf(number),
      status: params.status,
      recallInterval: params.recallInterval.trim().slice(0, 40) || null,
    };
    let { id } = params;
    if (id) {
      const { count } = await prisma.treatmentPlanItem.updateMany({
        where: { id, organizationId, patientId: patient.id },
        data,
      });
      if (count === 0) return { ok: false, error: "That step is no longer in the plan. Refresh to see it." };
    } else {
      const item = await prisma.treatmentPlanItem.create({
        data: { ...data, organizationId, patientId: patient.id },
        select: { id: true },
      });
      id = item.id;
    }

    await writeAuditLog({
      organizationId,
      actorUserId: user.id,
      action: params.id ? "treatment.plan_updated" : "treatment.plan_added",
      resourceType: "TreatmentPlanItem",
      resourceId: id,
      metadata: { patientId: patient.id, procedure, tooth: data.tooth, status: data.status },
    });
    revalidatePatient(patient.id);
    return { ok: true };
  } catch (error) {
    reportFailure("saveTreatmentPlanItem", error);
    return { ok: false, error: "Couldn't save the treatment plan. Please try again." };
  }
}

/**
 * Takes out a planned step added by mistake. Once care has started, was done or
 * was turned down, the step is part of the patient's record and stays.
 */
export async function removeTreatmentPlanItem(patientId: string, id: string): Promise<ChartResult> {
  try {
    const { user } = await requirePermission("treatment.log");
    const { organizationId } = user;
    const item = await prisma.treatmentPlanItem.findFirst({ where: { id, organizationId, patientId } });
    if (!item) return { ok: false, error: "That step is no longer in the plan. Refresh to see it." };
    const { count } = await prisma.treatmentPlanItem.deleteMany({
      where: { id, organizationId, patientId, status: "PLANNED" },
    });
    if (count === 0) return { ok: false, error: "Only a planned step can be removed. This one is part of the record." };

    await writeAuditLog({
      organizationId,
      actorUserId: user.id,
      action: "treatment.plan_removed",
      resourceType: "TreatmentPlanItem",
      resourceId: id,
      metadata: { patientId, procedure: item.procedure, tooth: item.tooth, status: item.status },
    });
    revalidatePatient(patientId);
    return { ok: true };
  } catch (error) {
    reportFailure("removeTreatmentPlanItem", error);
    return { ok: false, error: "Couldn't remove that step. Please try again." };
  }
}
