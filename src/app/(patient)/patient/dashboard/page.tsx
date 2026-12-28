import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/patient/EmptyState";
import { HelpCard } from "@/components/patient/HelpCard";
import { TeethAtAGlance } from "@/components/patient/TeethAtAGlance";
import { QuickActions } from "@/components/patient/QuickActions";
import { NextAppointmentPanel } from "@/components/patient/NextAppointmentPanel";
import { BillingOverviewCard } from "@/components/patient/BillingOverviewCard";
import { CheckmarkIcon } from "@/components/ui/icons/purity-raster-icons";
import { TreatmentProgress } from "@/components/patient/TreatmentProgress";
import {
  greetingFor,
  formatFriendlyDate,
} from "@/components/patient/formatters";
import { requirePageRole } from "@/lib/auth/require-portal";
import { getPatientForUser } from "@/lib/data/patients";
import { getPracticeDetails } from "@/lib/data/organization";
import { ownVisits } from "@/lib/data/appointments";
import { treatmentPlanForPatient } from "@/lib/data/treatment";
import { patientBillingOverview } from "@/lib/data/billing";
import { DEFAULT_CLINIC_TIMEZONE } from "@/lib/datetime";
import { summarisePlan } from "@/lib/treatment-plan";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "Your next visit, treatment progress, balance and quick links to your care.",
};

export default async function PatientDashboardPage() {
  const { user } = await requirePageRole(["PATIENT"]);
  const patient = await getPatientForUser(user.id);
  if (!patient) notFound();

  const now = new Date();
  const practice = await getPracticeDetails(user.organizationId);
  const timeZone = practice?.timezone ?? DEFAULT_CLINIC_TIMEZONE;
  const practiceName = practice?.name ?? "your practice";

  const [{ upcoming }, plan, billing] = await Promise.all([
    ownVisits(user.organizationId, patient.id),
    treatmentPlanForPatient(user.organizationId, patient.id),
    patientBillingOverview(user.organizationId, patient.id, timeZone),
  ]);
  const { open, active, title } = summarisePlan(plan);

  return (
    <div className="flex flex-col gap-6">
      <div className="animate-rise-in stagger-0">
        <h1 className="text-2xl font-semibold tracking-tight text-text-primary">
          {greetingFor(now, timeZone)}, {patient.firstName}
        </h1>
        <p className="text-sm text-text-secondary">
          {formatFriendlyDate(now, timeZone)} • {practiceName}
        </p>
      </div>

      {/*
        * One grid rather than two independent columns.
        *
        * Each row places a wide card (2 of 3) next to a narrow one, and grid
        * rows share a height, so the cards line up across the page instead of
        * each column drifting to its own rhythm. `items-stretch` (the default)
        * plus `h-full` on the cards is what makes both sides of a row meet at
        * the same baseline.
        *
        * Collapsing to one column on a phone gives the order a patient wants
        * anyway: what needs work, when they're next seen, what they can do,
        * what they owe.
        */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <Card className="animate-rise-in stagger-1 flex h-full flex-col transition-shadow duration-300 ease-out hover:shadow-card-hover md:col-span-2">
          <CardHeader>
            <CardTitle>Your teeth at a glance</CardTitle>
            <Link
              href="/patient/care"
              className="touch-link group gap-1 rounded-[var(--radius-sm)] text-sm font-medium text-[var(--color-brand-blue-text)] transition-colors duration-200 ease-out hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
            >
              View my care
              <ChevronRight
                className="h-4 w-4 transition-transform duration-200 ease-out group-hover:translate-x-0.5 motion-reduce:group-hover:translate-x-0"
                aria-hidden="true"
              />
            </Link>
          </CardHeader>
          <CardContent className="flex flex-1 items-center justify-center">
            <TeethAtAGlance items={plan} />
          </CardContent>
        </Card>

        <NextAppointmentPanel
          appointment={upcoming[0] ?? null}
          practiceName={practiceName}
          timeZone={timeZone}
        />

        <QuickActions />

        {billing && (
        <section aria-labelledby="balance-heading" className="flex h-full flex-col gap-2">
              <div className="flex items-center justify-between gap-3">
                <h2
                  id="balance-heading"
                  className="text-[15px] font-semibold tracking-tight text-text-primary"
                >
                  My balance
                </h2>
                <Link
                  href="/patient/billing"
                  className="touch-link group gap-1 rounded-[var(--radius-sm)] text-sm font-medium text-[var(--color-brand-blue-text)] transition-colors duration-200 ease-out hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
                >
                  View details
                  <ChevronRight
                    className="h-4 w-4 transition-transform duration-200 ease-out group-hover:translate-x-0.5 motion-reduce:group-hover:translate-x-0"
                    aria-hidden="true"
                  />
                </Link>
              </div>
              <BillingOverviewCard overview={billing} timeZone={timeZone} />
            </section>
          )}

        <Card className="animate-rise-in stagger-3 flex h-full flex-col transition-shadow duration-300 ease-out hover:shadow-card-hover md:col-span-2">
            <CardHeader>
              <CardTitle>My treatment</CardTitle>
              {active && <Badge tone="brand-teal">In progress</Badge>}
            </CardHeader>
            <CardContent>
              {open > 0 ? (
                <>
                  <p className="mb-4 text-base font-semibold text-text-primary">{title}</p>
                  <TreatmentProgress items={plan} />
                </>
              ) : (
                <EmptyState
                  icon={CheckmarkIcon}
                  title="Nothing planned right now"
                  description="If your dentist plans treatment for you, you can follow it here."
                />
              )}
          </CardContent>
        </Card>


        <HelpCard
          className="h-full"
          title="We're here to help"
          text="Have a question or need support? Contact our care team."
          contact={{ canMessage: patient.canMessageCareTeam, phone: practice?.phone ?? null }}
        />
      </div>

    </div>
  );
}
