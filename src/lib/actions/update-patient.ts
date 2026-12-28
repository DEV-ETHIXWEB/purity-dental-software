"use server";

import { requirePermission } from "@/lib/auth/authorize";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { revalidatePatient } from "@/lib/revalidate";
import { patientIdentitySchema } from "@/lib/patient-registration-schema";
import { patientFullName } from "@/lib/patient-format";
import { isEmail, isPhone } from "@/lib/validation/contact";
import type { PermissionKey } from "@/lib/auth/permissions";
import type { Prisma } from "@/generated/prisma/client";
import { reportFailure } from "@/lib/report-failure";

/** Edits to the patient record, one group of fields each. Medical history has its own action. */

interface ActionResult {
  ok: boolean;
  error?: string;
}

async function savePatient(
  patientId: string,
  permission: PermissionKey,
  action: string,
  data: Prisma.PatientUpdateInput,
): Promise<ActionResult> {
  try {
    const session = await requirePermission(permission);
    const { organizationId } = session.user;
    const patient = await prisma.patient.findFirst({
      where: { id: patientId, organizationId },
      select: { id: true },
    });
    if (!patient) return { ok: false, error: "Patient not found." };

    const saved = await prisma.patient.update({
      where: { id: patient.id },
      data,
      select: { firstName: true, lastName: true, userId: true },
    });
    if (saved.userId) {
      // Their login shows the same name as their record.
      await prisma.user.update({ where: { id: saved.userId }, data: { name: patientFullName(saved) } });
    }
    await writeAuditLog({
      organizationId,
      actorUserId: session.user.id,
      action,
      resourceType: "Patient",
      resourceId: patient.id,
    });
    revalidatePatient(patient.id);
    return { ok: true };
  } catch (error) {
    reportFailure("savePatient", error);
    return { ok: false, error: "Couldn't save those changes. Please try again." };
  }
}

export async function updatePatientContact(
  patientId: string,
  data: { phone: string; email: string },
): Promise<ActionResult> {
  const phone = data.phone.trim();
  const email = data.email.trim().toLowerCase();
  if (!isPhone(phone)) return { ok: false, error: "Enter a valid phone number." };
  if (email && !isEmail(email)) return { ok: false, error: "Enter a valid email address." };
  return savePatient(patientId, "patients.manage", "patient.contact_updated", { phone, email: email || null });
}

export async function updatePatientBilling(
  patientId: string,
  data: { insuranceProvider: string; insurancePlan: string },
): Promise<ActionResult> {
  const insuranceProvider = data.insuranceProvider.trim();
  const insurancePlan = data.insurancePlan.trim();
  if (insuranceProvider.length > 80 || insurancePlan.length > 80) {
    return { ok: false, error: "Keep the insurer and plan names under 80 characters." };
  }
  if (insurancePlan && !insuranceProvider) return { ok: false, error: "Add the insurance provider too." };
  return savePatient(patientId, "patients.manage", "patient.billing_updated", {
    insuranceProvider: insuranceProvider || null,
    insurancePlan: insurancePlan || null,
  });
}

/** Name, date of birth and sex. */
export async function updatePatientDemographics(
  patientId: string,
  data: { firstName: string; lastName: string; dateOfBirth: string; sex: string },
): Promise<ActionResult> {
  const parsed = patientIdentitySchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  return savePatient(patientId, "patients.register", "patient.demographics_updated", {
    ...parsed.data,
    dateOfBirth: new Date(parsed.data.dateOfBirth),
  });
}
