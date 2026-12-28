import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HelpCard } from "@/components/patient/HelpCard";
import { requirePageRole } from "@/lib/auth/require-portal";
import { ownVisits } from "@/lib/data/appointments";
import { getPracticeDetails } from "@/lib/data/organization";
import { getPatientForUser } from "@/lib/data/patients";
import { listProviders } from "@/lib/data/providers";
import { PatientAppointmentsView } from "./PatientAppointmentsView";

export const metadata: Metadata = {
  title: "Appointments",
  description: "Book a new visit, see what's coming up, and review your visit history.",
};

export default async function PatientAppointmentsPage() {
  const { user } = await requirePageRole(["PATIENT"]);
  const patient = await getPatientForUser(user.id);
  if (!patient) notFound();

  const [{ upcoming, past }, providers, practice] = await Promise.all([
    ownVisits(user.organizationId, patient.id),
    listProviders(user.organizationId),
    getPracticeDetails(user.organizationId),
  ]);
  const phone = practice?.phone ?? null;
  const bookable = providers.map(({ id, name, role }) => ({ id, name, role }));
  const seen = [...past, ...upcoming].map((visit) => visit.provider.id);
  const usual = seen.find((id) => bookable.some((p) => p.id === id)) ?? bookable[0]?.id ?? "";

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-text-primary">Appointments</h1>
        <p className="text-sm text-text-secondary">
          Book a new visit, see what&apos;s coming up, and look back at past ones.
        </p>
      </div>
      <PatientAppointmentsView
        upcoming={upcoming}
        past={past}
        providers={bookable}
        defaultProviderId={usual}
        phone={phone}
      />
      <HelpCard
        text="Can't find a time that suits you? We can help."
        contact={{ canMessage: patient.canMessageCareTeam, phone }}
      />
    </div>
  );
}
