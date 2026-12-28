import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/Card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/Tabs";
import { PatientProfileHeader } from "@/components/dentist/PatientProfileHeader";
import { ContactDetailsCard } from "@/components/dentist/ContactDetailsCard";
import { BillingDetailsCard } from "@/components/dentist/BillingDetailsCard";
import { MedicalHistorySection } from "@/components/dentist/MedicalHistorySection";
import { ClinicalNotesPanel } from "@/components/dentist/ClinicalNotesPanel";
import { LogTreatment } from "@/components/dentist/LogTreatment";
import { PerioPanel } from "@/components/dentist/PerioPanel";
import { TreatmentPlanPanel } from "@/components/dentist/TreatmentPlanPanel";
import { ToothChart } from "@/components/dentist/ToothChart";
import { PatientDocumentsPanel } from "@/components/dentist/PatientDocumentsPanel";
import { PatientPrescriptionsPanel } from "@/components/dentist/PatientPrescriptionsPanel";
import { PatientConsentFormsPanel } from "@/components/dentist/PatientConsentFormsPanel";
import { requirePagePermission } from "@/lib/auth/require-portal";
import { getPatientById } from "@/lib/data/patients";
import { patientFullName } from "@/lib/patient-format";
import { loadPatientProfile } from "@/lib/data/patient-profile";

export async function generateMetadata({
  params,
}: PageProps<"/hygienist/patients/[patientId]">): Promise<Metadata> {
  const session = await requirePagePermission("patients.view", ["HYGIENIST", "ADMIN"]);
  const { patientId } = await params;
  const patient = await getPatientById(session.user.organizationId, patientId);
  return {
    title: patient ? patientFullName(patient) : "Patient not found",
    description: patient
      ? `Clinical profile, treatment plan, and billing details for ${patientFullName(patient)}.`
      : undefined,
  };
}

export default async function HygienistPatientProfilePage({
  params,
}: PageProps<"/hygienist/patients/[patientId]">) {
  const session = await requirePagePermission("patients.view", ["HYGIENIST", "ADMIN"]);
  const { patientId } = await params;
  const profile = await loadPatientProfile(session, patientId);
  if (!profile) notFound();
  const { patient, plan, perio, records, notes, fees, taxRateBps, timeZone } = profile;

  return (
    <div className="flex flex-col gap-6">
      <PatientProfileHeader patient={patient}
        action={
            <LogTreatment
              patient={{ id: patient.id, medicalAlerts: patient.medicalAlerts, medicalReviewedAt: patient.medicalReviewedAt }}
              patientName={patientFullName(patient)}
              fees={fees}
              taxRateBps={taxRateBps}
            />
          }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[18rem_minmax(0,1fr)] xl:grid-cols-3">
        <div className="xl:col-span-1">
          <Card className="divide-y divide-border">
            <ContactDetailsCard patient={patient} canEdit />
            <BillingDetailsCard patient={patient} canEdit />
            <section className="p-4">
              <MedicalHistorySection patient={patient} />
            </section>
          </Card>
        </div>

        <div className="xl:col-span-2">
          <Card>
            <CardContent>
              <Tabs defaultValue="treatment-plan">
                <TabsList>
                  <TabsTrigger value="treatment-plan">Treatment Plan</TabsTrigger>
                  <TabsTrigger value="perio-chart">Perio Chart</TabsTrigger>
                  <TabsTrigger value="notes">Notes</TabsTrigger>
<TabsTrigger value="documents">Docs &amp; Rx</TabsTrigger>
                  <TabsTrigger value="tooth-chart">Tooth Chart</TabsTrigger>
                </TabsList>

                <TabsContent value="treatment-plan">
                  <TreatmentPlanPanel
                patientId={patient.id}
                items={plan}
                procedures={fees.map((fee) => fee.name)}
              />
                </TabsContent>

                <TabsContent value="perio-chart">
                  <PerioPanel patientId={patient.id} readings={perio} timeZone={timeZone} />
                </TabsContent>

                <TabsContent value="notes">
                  <ClinicalNotesPanel patientId={patient.id} notes={notes} timeZone={timeZone} />
                </TabsContent>

                <TabsContent value="documents">
                  <div className="flex flex-col gap-8">
                    <PatientDocumentsPanel patientId={patient.id} documents={records.documents} />
                    <PatientPrescriptionsPanel patient={patient} prescriptions={records.prescriptions} />
                    <PatientConsentFormsPanel patientId={patient.id} forms={records.consentForms} />
                  </div>
                </TabsContent>

                <TabsContent value="tooth-chart">
                  <ToothChart items={plan} />
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
