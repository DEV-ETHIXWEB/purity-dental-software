import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/Card";
import { Tabs, TabsList, TabsTrigger, TabsContent, TabLink } from "@/components/ui/Tabs";
import { PatientProfileHeader } from "@/components/dentist/PatientProfileHeader";
import { ContactDetailsCard } from "@/components/dentist/ContactDetailsCard";
import { BillingDetailsCard } from "@/components/dentist/BillingDetailsCard";
import { MedicalHistorySection } from "@/components/dentist/MedicalHistorySection";
import { TreatmentPlanTable } from "@/components/dentist/TreatmentPlanTable";
import { ClinicalNotesPanel } from "@/components/dentist/ClinicalNotesPanel";
import { LogTreatment } from "@/components/dentist/LogTreatment";
import { PerioPanel } from "@/components/dentist/PerioPanel";
import { TreatmentPlanPanel } from "@/components/dentist/TreatmentPlanPanel";
import { PerioChartCard } from "@/components/dentist/PerioChartCard";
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
}: PageProps<"/patients/[patientId]">): Promise<Metadata> {
  const session = await requirePagePermission("patients.view", ["DENTIST", "ADMIN"]);
  const { patientId } = await params;
  const patient = await getPatientById(session.user.organizationId, patientId);
  return {
    title: patient ? patientFullName(patient) : "Patient not found",
    description: patient
      ? `Clinical profile, treatment plan, and billing details for ${patientFullName(patient)}.`
      : undefined,
  };
}

const PANEL_HEADING = "text-[15px] font-semibold tracking-tight text-text-primary";

export default async function PatientProfilePage({
  params,
}: PageProps<"/patients/[patientId]">) {
  const session = await requirePagePermission("patients.view", ["DENTIST", "ADMIN"]);
  const { patientId } = await params;
  const profile = await loadPatientProfile(session, patientId);
  if (!profile) notFound();
  const { patient, plan, perio, records, notes, fees, taxRateBps, timeZone } = profile;

  return (
    <div className="flex flex-col gap-6">
      {/*
       * Identity, contact and billing read as one header band rather than a
       * stack of separate cards, matching the reference profile. Each is
       * still its own editable section — `divide-x` just makes the seams
       * read as columns instead of boxes.
       */}
      <Card className="animate-rise-in stagger-0 grid grid-cols-1 divide-y divide-border transition-shadow duration-300 ease-out hover:shadow-card-hover xl:grid-cols-3 xl:divide-x xl:divide-y-0">
        <PatientProfileHeader patient={patient}
          variant="section"
          action={
            <LogTreatment
              patient={{ id: patient.id, medicalAlerts: patient.medicalAlerts, medicalReviewedAt: patient.medicalReviewedAt }}
              patientName={patientFullName(patient)}
              fees={fees}
              taxRateBps={taxRateBps}
            />
          }
        />
        <ContactDetailsCard patient={patient} canEdit />
        <BillingDetailsCard patient={patient} canEdit />
      </Card>

      <Card className="animate-rise-in stagger-1 transition-shadow duration-300 ease-out hover:shadow-card-hover">
        <CardContent>
          <Tabs defaultValue="overview">
            <TabsList>
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="medical-history">Medical History</TabsTrigger>
              <TabsTrigger value="treatment-plan">Treatment Plan</TabsTrigger>
              <TabsTrigger value="perio-chart">Perio Chart</TabsTrigger>
              <TabsTrigger value="notes">Notes</TabsTrigger>
<TabsTrigger value="documents">Docs &amp; Rx</TabsTrigger>
              <TabsTrigger value="tooth-chart">Tooth Chart</TabsTrigger>
            </TabsList>

            {/* Overview: the three things a clinician wants before picking up
                a handpiece, side by side, each linking through to its tab. */}
            <TabsContent value="overview" className="min-h-72">
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-7">
                <section className="animate-rise-in stagger-1 md:col-span-2">
                  <MedicalHistorySection patient={patient} />
                </section>

                <section className="animate-rise-in stagger-2 flex min-w-0 flex-col gap-3 xl:col-span-3">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className={PANEL_HEADING}>Treatment Plan</h3>
                    <TabLink
                      value="treatment-plan"
                      className="touch-link group/link gap-1.5 rounded-[var(--radius-sm)] text-sm font-medium text-[var(--color-brand-blue-text)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
                    >
                      Open plan
                      <ArrowRight
                        className="h-3.5 w-3.5 transition-transform duration-200 ease-out group-hover/link:translate-x-1 motion-reduce:group-hover/link:translate-x-0"
                        aria-hidden="true"
                      />
                    </TabLink>
                  </div>
                  <TreatmentPlanTable items={plan} />
                </section>

                <section className="animate-rise-in stagger-3 flex min-w-0 flex-col gap-3 xl:col-span-2">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className={PANEL_HEADING}>Perio chart</h3>
                    <TabLink
                      value="perio-chart"
                      className="touch-link group/link gap-1.5 rounded-[var(--radius-sm)] text-sm font-medium text-[var(--color-brand-blue-text)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
                    >
                      Open chart
                      <ArrowRight
                        className="h-3.5 w-3.5 transition-transform duration-200 ease-out group-hover/link:translate-x-1 motion-reduce:group-hover/link:translate-x-0"
                        aria-hidden="true"
                      />
                    </TabLink>
                  </div>
                  <PerioChartCard readings={perio} timeZone={timeZone} />
                </section>
              </div>
            </TabsContent>

            <TabsContent value="medical-history" className="min-h-72">
              <div className="max-w-xl">
                <MedicalHistorySection patient={patient} />
              </div>
            </TabsContent>

            <TabsContent value="treatment-plan" className="min-h-72">
              <TreatmentPlanPanel
                patientId={patient.id}
                items={plan}
                procedures={fees.map((fee) => fee.name)}
              />
            </TabsContent>

            <TabsContent value="perio-chart" className="min-h-72">
              <PerioPanel patientId={patient.id} readings={perio} timeZone={timeZone} />
            </TabsContent>

            <TabsContent value="notes" className="min-h-72">
              <ClinicalNotesPanel patientId={patient.id} notes={notes} timeZone={timeZone} />
            </TabsContent>

            <TabsContent value="documents" className="min-h-72">
              <div className="flex flex-col gap-8">
                <PatientDocumentsPanel patientId={patient.id} documents={records.documents} />
                <PatientPrescriptionsPanel patient={patient} prescriptions={records.prescriptions} />
                <PatientConsentFormsPanel patientId={patient.id} forms={records.consentForms} />
              </div>
            </TabsContent>

            <TabsContent value="tooth-chart" className="min-h-72">
              <ToothChart items={plan} />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
