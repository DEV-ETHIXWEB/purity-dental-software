import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronRight, Heart } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/patient/EmptyState";
import { HelpCard } from "@/components/patient/HelpCard";
import {
  ToothIconFilled,
  CrownIconFilled,
  DocumentIconFilled,
  ClockSlotIconFilled,
} from "@/components/ui/icons/purity-icons";
import { PrescriptionIcon } from "@/components/ui/icons/purity-raster-icons";
import { TeethAtAGlance } from "@/components/patient/TeethAtAGlance";
import { ConsentFormsCard } from "@/components/patient/ConsentFormsCard";
import { PatientRecordsCard } from "@/components/patient/PatientRecordsCard";
import { TreatmentPlanCard } from "@/components/patient/TreatmentPlanCard";
import { SwitchDentistModal } from "@/components/patient/SwitchDentistModal";
import { requirePageRole } from "@/lib/auth/require-portal";
import { getPatientForUser } from "@/lib/data/patients";
import { treatmentPlanForPatient } from "@/lib/data/treatment";
import { ownVisits } from "@/lib/data/appointments";
import { patientRecords } from "@/lib/data/clinical-records";
import { listProviders } from "@/lib/data/providers";
import { getPracticeDetails } from "@/lib/data/organization";
import { DEFAULT_CLINIC_TIMEZONE } from "@/lib/datetime";
import { summarisePlan } from "@/lib/treatment-plan";

export const metadata: Metadata = {
  title: "My Care",
  description: "Your oral health overview, treatment plan, forms and prescriptions.",
};

const QUICK_ACTIONS = [
  { href: "#prescriptions", label: "Prescriptions", Icon: PrescriptionIcon },
  { href: "#treatment-plan", label: "My plan", Icon: DocumentIconFilled },
  { href: "/patient/appointments", label: "Visits", Icon: ClockSlotIconFilled },
];

const ROW_CLASSES =
  "group flex w-full items-center gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-4 text-left transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-border-strong hover:shadow-card active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)] motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100";

export default async function PatientCarePage() {
  const { user } = await requirePageRole(["PATIENT"]);
  const patient = await getPatientForUser(user.id);
  if (!patient) notFound();
  const { organizationId } = user;

  const [practice, plan, providers, visits, records] = await Promise.all([
    getPracticeDetails(organizationId),
    treatmentPlanForPatient(organizationId, patient.id),
    listProviders(organizationId),
    ownVisits(organizationId, patient.id),
    patientRecords(organizationId, patient.id),
  ]);
  const timeZone = practice?.timezone ?? DEFAULT_CLINIC_TIMEZONE;
  const { steps, active, done, open, title, percentDone } = summarisePlan(plan);

  // Whoever they have really seen, or are booked with. Nobody is guessed for a new patient.
  const seen = [...visits.past, ...visits.upcoming].filter(
    (visit) => visit.status !== "CANCELLED" && visit.status !== "NO_SHOW",
  );
  const currentProvider = seen.find((visit) => visit.provider.role === "DENTIST")?.provider ?? seen[0]?.provider;
  // The request goes to the front desk as a message, so it needs messaging switched on.
  const otherDentists = patient.canMessageCareTeam
    ? providers.filter((p) => p.role === "DENTIST" && p.id !== currentProvider?.id)
    : [];

  return (
    <div className="flex flex-col gap-6">
      <div className="animate-rise-in stagger-0">
        <h1 className="text-2xl font-semibold tracking-tight text-text-primary">My Care</h1>
        <p className="text-sm text-text-secondary">Your oral health overview and care details.</p>
      </div>

      {/* The last card in each column grows, so both end level. */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2 [&>*:last-child]:flex-1">
          <Card className="animate-rise-in stagger-1 transition-shadow duration-300 ease-out hover:shadow-card-hover">
            <CardHeader>
              <CardTitle>Your teeth at a glance</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-5 sm:grid-cols-[1fr_auto] sm:items-center">
              <TeethAtAGlance items={plan} />

              <div className="decor-radial-blue-teal flex flex-col items-center gap-2 rounded-[var(--radius-xl)] border border-border p-4 text-center sm:w-44">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-surface shadow-card">
                  <Heart className="h-5 w-5 text-[var(--color-brand-blue-text)]" aria-hidden="true" />
                </span>
                <p className="text-sm font-semibold text-text-primary">
                  {open === 0 ? "Nothing planned right now" : `${open} ${open === 1 ? "step" : "steps"} to go`}
                </p>
                <p className="text-xs leading-relaxed text-text-secondary">
                  {open === 0
                    ? "Keep up your daily care and regular check-ups."
                    : "Your dentist has a plan in place. See each step below."}
                </p>
              </div>
            </CardContent>
          </Card>

          {open > 0 && (
            <Link href="#treatment-plan" className={ROW_CLASSES}>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-info-bg">
                <ToothIconFilled className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-medium text-text-secondary">
                  Treatment overview
                </span>
                <span className="block text-base font-semibold leading-snug text-text-primary">
                  {title}
                </span>
                <span className="block truncate text-xs text-text-secondary">
                  {active ? `Now: ${active.procedure}` : "Not started yet"}
                </span>
                <span className="mt-2 flex items-center gap-3">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-sunken">
                    <span
                      className={`meter-fill block h-full rounded-full meter-fill-${Math.round(percentDone / 5) * 5}`}
                    />
                  </span>
                  <span className="shrink-0 text-xs text-text-secondary">
                    {done} of {steps.length} done
                  </span>
                </span>
              </span>
              <ChevronRight
                className="h-5 w-5 shrink-0 text-text-secondary transition-transform duration-200 ease-out group-hover:translate-x-0.5 motion-reduce:group-hover:translate-x-0"
                aria-hidden="true"
              />
            </Link>
          )}

          <section id="treatment-plan" className="flex scroll-mt-4 flex-col gap-3">
            <h2 className="text-[15px] font-semibold tracking-tight text-text-primary">
              Your treatment plan
            </h2>
            {plan.length > 0 ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {plan.map((item) => (
                  <TreatmentPlanCard key={item.id} item={item} />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={CrownIconFilled}
                title="No treatment plan"
                description="If your dentist plans treatment for you, each step will show up here."
              />
            )}
          </section>
        </div>

        <div className="flex flex-col gap-6 [&>*:last-child]:flex-1">
          <section id="forms" className="flex scroll-mt-4 flex-col gap-3">
            <h2 className="text-[15px] font-semibold tracking-tight text-text-primary">
              Forms to sign
            </h2>
            <ConsentFormsCard forms={records.consentForms} />
          </section>

          <section id="prescriptions" className="flex scroll-mt-4 flex-col gap-3">
            <h2 className="text-[15px] font-semibold tracking-tight text-text-primary">
              Prescriptions &amp; records
            </h2>
            <PatientRecordsCard
              prescriptions={records.prescriptions}
              documents={records.documents}
              timeZone={timeZone}
            />
          </section>

          <Card className="animate-rise-in stagger-2 transition-shadow duration-300 ease-out hover:shadow-card-hover">
            <CardHeader>
              <CardTitle>Quick actions</CardTitle>
            </CardHeader>
            <CardContent className="pt-3">
              <ul className="grid grid-cols-3 gap-2.5">
                {QUICK_ACTIONS.map(({ href, label, Icon }) => (
                  <li key={label}>
                    <Link
                      href={href}
                      className="group flex h-full min-h-11 flex-col items-center justify-center gap-1.5 rounded-[var(--radius-lg)] border border-border px-2 py-3 text-center transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-border-strong hover:bg-surface-muted hover:shadow-card active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)] motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100"
                    >
                      <Icon
                        className="h-5 w-5 shrink-0 transition-transform duration-200 ease-out group-hover:scale-110 motion-reduce:group-hover:scale-100"
                        aria-hidden="true"
                      />
                      <span className="text-xs font-medium leading-snug text-text-primary">
                        {label}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          {currentProvider && (
            <Card className="animate-rise-in stagger-4 transition-shadow duration-300 ease-out hover:shadow-card-hover">
              <CardContent className="flex flex-wrap items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-muted">
                  <ToothIconFilled className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1 basis-40">
                  <p className="text-xs text-text-secondary">You&apos;re under the care of</p>
                  <p className="truncate text-sm font-semibold text-text-primary">
                    {currentProvider.name}
                  </p>
                </div>
                {otherDentists.length > 0 && (
                  <SwitchDentistModal
                    patientId={patient.id}
                    currentProviderName={currentProvider.name}
                    alternateProviders={otherDentists.map(({ id, name }) => ({ id, name }))}
                  />
                )}
              </CardContent>
            </Card>
          )}

          <HelpCard
            text="Have a question about your care? We're here to help."
            contact={{ canMessage: patient.canMessageCareTeam, phone: practice?.phone ?? null }}
          />
        </div>
      </div>
    </div>
  );
}
