import type { Metadata } from "next";
import { PatientsTable } from "@/components/dentist/PatientsTable";
import { OverdueRecallsCard } from "@/components/hygienist/OverdueRecallsCard";
import { requirePagePermission } from "@/lib/auth/require-portal";
import { findPatients, listFollowUps, recentlyRemindedPatientIds } from "@/lib/data/patients";
import { clinicTimeZone } from "@/lib/data/organization";

export const metadata: Metadata = {
  title: "Patients",
  description: "Search and manage the practice's patient roster.",
};

export default async function HygienistPatientsPage({ searchParams }: PageProps<"/hygienist/patients">) {
  const session = await requirePagePermission("patients.view", ["HYGIENIST", "ADMIN"]);
  const { organizationId } = session.user;
  const [list, followUps, timeZone] = await Promise.all([
    findPatients(organizationId, await searchParams),
    listFollowUps(organizationId, 10),
    clinicTimeZone(organizationId),
  ]);
  const reminded = await recentlyRemindedPatientIds(
    organizationId,
    followUps.map((p) => p.id),
  );

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-text-primary">Patients</h1>
        <p className="text-sm text-text-secondary">
          {list.total} {list.total === 1 ? "patient" : "patients"} in the practice.
        </p>
      </div>

      <OverdueRecallsCard patients={followUps} remindedPatientIds={[...reminded]} />

      <PatientsTable list={list} basePath="/hygienist" timeZone={timeZone} />
    </div>
  );
}
