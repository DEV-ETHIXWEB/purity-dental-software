import type { Metadata } from "next";
import { PatientsTable } from "@/components/dentist/PatientsTable";
import { requirePagePermission } from "@/lib/auth/require-portal";
import { findPatients } from "@/lib/data/patients";
import { clinicTimeZone } from "@/lib/data/organization";

export const metadata: Metadata = {
  title: "Patients",
  description: "Search and manage your practice's patient roster.",
};

export default async function PatientsPage({ searchParams }: PageProps<"/patients">) {
  const session = await requirePagePermission("patients.view", ["DENTIST", "ADMIN"]);
  const { organizationId } = session.user;
  const [list, timeZone] = await Promise.all([
    findPatients(organizationId, await searchParams),
    clinicTimeZone(organizationId),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-text-primary">Patients</h1>
        <p className="text-sm text-text-secondary">
          {list.total} {list.total === 1 ? "patient" : "patients"} in your practice.
        </p>
      </div>

      <PatientsTable list={list} timeZone={timeZone} />
    </div>
  );
}
