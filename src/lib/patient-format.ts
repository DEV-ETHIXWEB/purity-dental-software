import type { Patient, PatientSex } from "@/generated/prisma/client";

/**
 * Pure, client-safe patient formatting helpers — deliberately NOT in
 * `src/lib/data/patients.ts` (which is `"server-only"` and pulls in Prisma
 * transitively). Client Components need these two functions constantly
 * (name/age display), so they live in their own dependency-free module that
 * both server and client code can import.
 */

export function patientFullName(p: Pick<Patient, "firstName" | "lastName">): string {
  return `${p.firstName} ${p.lastName}`;
}

/** Birth dates are stored as midnight UTC, so they are read back in UTC too. */
export function patientAge(p: Pick<Patient, "dateOfBirth">, today: Date = new Date()): number {
  const dob = p.dateOfBirth;
  let age = today.getFullYear() - dob.getUTCFullYear();
  const m = today.getMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getUTCDate())) age--;
  return age;
}

/**
 * What a schedule, list or card shows about a patient. Lists select only this:
 * the whole record also holds insurance, conditions and contact details that a
 * day view has no use for.
 */
export const PATIENT_SUMMARY_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  dateOfBirth: true,
  photoUrl: true,
  phone: true,
  medicalAlerts: true,
} as const;

export type PatientSummary = Pick<Patient, keyof typeof PATIENT_SUMMARY_SELECT>;

export const SEX_LABEL: Record<PatientSex, string> = {
  MALE: "Male",
  FEMALE: "Female",
  OTHER: "Other",
  UNKNOWN: "Sex not on file",
};
