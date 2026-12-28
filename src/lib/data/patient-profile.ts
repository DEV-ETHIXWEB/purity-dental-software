import "server-only";
import { recordView } from "@/lib/auth/audit-log";
import type { CurrentSession } from "@/lib/auth/session";
import { patientRecords } from "@/lib/data/clinical-records";
import { activeFeeItems } from "@/lib/data/fees";
import { getPracticeDetails } from "@/lib/data/organization";
import { getPatientById } from "@/lib/data/patients";
import { clinicalNotes, perioReadings, treatmentPlanForPatient } from "@/lib/data/treatment";
import { DEFAULT_CLINIC_TIMEZONE } from "@/lib/datetime";

/** Everything on a clinician's patient page. Opening it is logged. Null when there is no such patient. */
export async function loadPatientProfile(session: CurrentSession, patientId: string) {
  const { organizationId } = session.user;
  const patient = await getPatientById(organizationId, patientId);
  if (!patient) return null;

  const [plan, perio, records, notes, fees, practice] = await Promise.all([
    treatmentPlanForPatient(organizationId, patient.id),
    perioReadings(organizationId, patient.id),
    patientRecords(organizationId, patient.id),
    clinicalNotes(organizationId, patient.id),
    activeFeeItems(organizationId),
    getPracticeDetails(organizationId),
    recordView(session, { action: "patient.viewed", resourceType: "Patient", resourceId: patient.id }),
  ]);
  return {
    patient,
    plan,
    perio,
    records,
    notes,
    fees,
    taxRateBps: practice?.taxRateBps ?? 0,
    timeZone: practice?.timezone ?? DEFAULT_CLINIC_TIMEZONE,
  };
}
