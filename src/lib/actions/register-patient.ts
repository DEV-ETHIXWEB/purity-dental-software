"use server";

import { prisma } from "@/lib/prisma";
import { AuthorizationError, requirePermission } from "@/lib/auth/authorize";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { patientFullName } from "@/lib/patient-format";
import { patientRegistrationSchema, type PatientRegistrationInput } from "@/lib/patient-registration-schema";
import { reportFailure } from "@/lib/report-failure";

/** Adds a patient to the signed-in person's own practice. Never takes the practice from the form. */

/** Someone already on file who could be the same person. */
export interface PossibleDuplicate {
  id: string;
  name: string;
  dateOfBirth: Date;
  phone: string | null;
  archived: boolean;
}

export type RegisterPatientResult =
  | { status: "success"; patientId: string }
  /** Nothing was saved: check these first, or send again with `confirmedNew`. */
  | { status: "duplicate"; matches: PossibleDuplicate[] }
  | { status: "error"; message: string; fieldErrors?: Record<string, string> };

export async function registerPatient(
  formData: FormData,
): Promise<RegisterPatientResult> {
  const raw = {
    firstName: String(formData.get("firstName") ?? ""),
    lastName: String(formData.get("lastName") ?? ""),
    dateOfBirth: String(formData.get("dateOfBirth") ?? ""),
    sex: String(formData.get("sex") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    email: String(formData.get("email") ?? ""),
    insuranceProvider: String(formData.get("insuranceProvider") ?? ""),
    insurancePlan: String(formData.get("insurancePlan") ?? ""),
    medicalAlerts: String(formData.get("medicalAlerts") ?? ""),
    conditions: String(formData.get("conditions") ?? ""),
    medications: String(formData.get("medications") ?? ""),
    noKnownAllergies: formData.get("noKnownAllergies") === "true",
  };

  const parsed = patientRegistrationSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (typeof field === "string" && !fieldErrors[field]) {
        fieldErrors[field] = issue.message;
      }
    }
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid input.",
      fieldErrors,
    };
  }

  let session;
  try {
    session = await requirePermission("patients.register");
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { status: "error", message: error.message };
    }
    return { status: "error", message: "Something went wrong. Please try again." };
  }

  const { organizationId } = session.user;
  const data = parsed.data;

  try {
    if (formData.get("confirmedNew") !== "true") {
      const matches = await possibleDuplicates(organizationId, data);
      if (matches.length > 0) return { status: "duplicate", matches };
    }

    const patient = await prisma.patient.create({
      data: {
        organizationId,
        firstName: data.firstName,
        lastName: data.lastName,
        dateOfBirth: new Date(data.dateOfBirth),
        sex: data.sex,
        phone: data.phone,
        email: data.email,
        insuranceProvider: data.insuranceProvider,
        insurancePlan: data.insurancePlan,
        medicalAlerts: data.medicalAlerts,
        conditions: data.conditions,
        medications: data.medications,
        // Null means "nobody asked", which is not "no allergies".
        medicalReviewedAt:
          data.medicalAlerts.length > 0 || data.noKnownAllergies ? new Date() : null,
      },
    });

    await writeAuditLog({
      organizationId,
      actorUserId: session.user.id,
      action: "patient.registered",
      resourceType: "Patient",
      resourceId: patient.id,
      metadata: { firstName: data.firstName, lastName: data.lastName },
    });

    return { status: "success", patientId: patient.id };
  } catch (error) {
    reportFailure("registerPatient", error);
    return {
      status: "error",
      message: "Patient registration is temporarily unavailable. Please try again shortly.",
    };
  }
}

/** Same full name, or same birthday with the first or last name also matching (a married name, a nickname). */
async function possibleDuplicates(
  organizationId: string,
  data: PatientRegistrationInput,
): Promise<PossibleDuplicate[]> {
  const firstName = { equals: data.firstName, mode: "insensitive" as const };
  const lastName = { equals: data.lastName, mode: "insensitive" as const };
  const matches = await prisma.patient.findMany({
    where: {
      organizationId,
      OR: [
        { firstName, lastName },
        { dateOfBirth: new Date(data.dateOfBirth), OR: [{ firstName }, { lastName }] },
      ],
    },
    select: { id: true, firstName: true, lastName: true, dateOfBirth: true, phone: true, status: true },
    take: 5,
  });
  return matches.map((patient) => ({
    id: patient.id,
    name: patientFullName(patient),
    dateOfBirth: patient.dateOfBirth,
    phone: patient.phone,
    archived: patient.status === "INACTIVE",
  }));
}
