"use server";

import { requireSession, AuthorizationError } from "@/lib/auth/authorize";
import { hasPermission } from "@/lib/auth/permissions";
import { findPatientOptions, type PatientOption } from "@/lib/data/patients";

/** Finds patients by name, email or phone, for the pickers on the booking and invoice forms. */
export async function searchPatients(query: string): Promise<PatientOption[]> {
  const { user } = await requireSession();
  // Booking and billing both start with choosing a patient, so any of the three will do.
  if (!(["patients.view", "schedule.manage", "billing.manage"] as const).some((key) => hasPermission(user, key))) {
    throw new AuthorizationError("You don't have permission to look up patients.", "FORBIDDEN");
  }
  return findPatientOptions(user.organizationId, String(query).slice(0, 100));
}
