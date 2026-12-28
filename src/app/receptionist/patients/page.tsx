import type { Metadata } from "next";
import Link from "next/link";
import { UserPlus } from "lucide-react";
import { PatientsTable } from "@/components/dentist/PatientsTable";
import { requirePagePermission } from "@/lib/auth/require-portal";
import { hasPermission } from "@/lib/auth/permissions";
import { assignedProviders, findPatients } from "@/lib/data/patients";
import { clinicTimeZone } from "@/lib/data/organization";

export const metadata: Metadata = {
  title: "Patients",
  description: "Search the practice's patient roster and register new patients.",
};

export default async function ReceptionistPatientsPage({
  searchParams,
}: PageProps<"/receptionist/patients">) {
  const session = await requirePagePermission("patients.view", ["RECEPTIONIST", "ADMIN"]);
  const { organizationId } = session.user;
  const [list, timeZone] = await Promise.all([
    findPatients(organizationId, await searchParams),
    clinicTimeZone(organizationId),
  ]);
  const providers = await assignedProviders(
    organizationId,
    list.patients.map((p) => p.id),
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-text-primary">Patients</h1>
          <p className="text-sm text-text-secondary">
            {list.total} {list.total === 1 ? "patient" : "patients"} in the practice.
          </p>
        </div>
        {hasPermission(session.user, "patients.register") && (
          <Link
            href="/receptionist/patients/new"
            className="cta-gradient-slide inline-flex h-10 items-center gap-2 self-start rounded-[var(--radius-lg)] px-4 text-sm font-medium text-white shadow-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Register Patient
          </Link>
        )}
      </div>

      <PatientsTable list={list} basePath="/receptionist" providers={providers} timeZone={timeZone} />
    </div>
  );
}
