import type { Metadata } from "next";
import { PatientsTable } from "@/components/dentist/PatientsTable";
import { OverdueRecallsCard } from "@/components/hygienist/OverdueRecallsCard";
import { requirePagePermission } from "@/lib/auth/require-portal";
import { listPatients, recentlyRemindedPatientIds } from "@/lib/data/patients";

export const metadata: Metadata = {
  title: "Patients",
  description: "Search and manage the practice's patient roster.",
};

export default async function HygienistPatientsPage({
  searchParams,
}: PageProps<"/hygienist/patients">) {
  const session = await requirePagePermission("patients.view", ["HYGIENIST", "ADMIN"]);
  const patients = await listPatients(session.user.organizationId);
  const reminded = await recentlyRemindedPatientIds(
    session.user.organizationId,
    patients.map((p) => p.id),
  );
  const { q } = await searchParams;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-text-primary">Patients</h1>
        <p className="text-sm text-text-secondary">
          {patients.length} {patients.length === 1 ? "patient" : "patients"} in the practice.
        </p>
      </div>

      <OverdueRecallsCard patients={patients} remindedPatientIds={[...reminded]} />

      <PatientsTable patients={patients} basePath="/hygienist" initialQuery={typeof q === "string" ? q : undefined} />
    </div>
  );
}
