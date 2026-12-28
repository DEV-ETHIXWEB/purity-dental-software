import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePagePermission } from "@/lib/auth/require-portal";
import { recordView } from "@/lib/auth/audit-log";
import { getPatientById, getPatientLogin } from "@/lib/data/patients";
import { patientFullName } from "@/lib/patient-format";
import { appointmentsForPatient } from "@/lib/data/appointments";
import { invoicesForPatient } from "@/lib/data/billing";
import { ReceptionistPatientProfileView } from "@/components/receptionist/ReceptionistPatientProfileView";

export async function generateMetadata({
  params,
}: PageProps<"/receptionist/patients/[patientId]">): Promise<Metadata> {
  const session = await requirePagePermission("patients.view", ["RECEPTIONIST", "ADMIN"]);
  const { patientId } = await params;
  const patient = await getPatientById(session.user.organizationId, patientId);
  return {
    title: patient ? patientFullName(patient) : "Patient",
    description: patient
      ? `Contact, billing, and appointment history for ${patientFullName(patient)}.`
      : "Patient profile.",
  };
}

export default async function ReceptionistPatientProfilePage({
  params,
}: PageProps<"/receptionist/patients/[patientId]">) {
  const session = await requirePagePermission("patients.view", ["RECEPTIONIST", "ADMIN"]);
  const { patientId } = await params;
  const patient = await getPatientById(session.user.organizationId, patientId);
  if (!patient) notFound();

  const [appointments, invoices, login] = await Promise.all([
    appointmentsForPatient(session.user.organizationId, patient.id),
    invoicesForPatient(session.user.organizationId, patient.id),
    getPatientLogin(patient.userId),
    recordView(session, { action: "patient.viewed", resourceType: "Patient", resourceId: patient.id }),
  ]);

  return (
    <ReceptionistPatientProfileView
      patient={patient}
      login={login}
      appointments={appointments}
      invoices={invoices}
    />
  );
}
