import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PatientRegistrationForm } from "@/components/receptionist/PatientRegistrationForm";
import { requirePagePermission } from "@/lib/auth/require-portal";

export const metadata: Metadata = {
  title: "Register Patient",
  description: "Register a new patient with contact, demographic, and insurance details.",
};

export default async function RegisterPatientPage() {
  // This page had no gate of its own — it relied entirely on the portal
  // layout's role check, so the one screen whose whole purpose is a
  // permission-gated action was the one screen not checking it.
  await requirePagePermission("patients.register", ["RECEPTIONIST", "ADMIN"]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div>
        <Link
          href="/receptionist/patients"
          className="touch-link mb-3 gap-1.5 text-sm font-medium text-text-secondary hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)] rounded-[var(--radius-sm)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Patients
        </Link>
        <h1 className="text-2xl font-semibold text-text-primary">Register Patient</h1>
        <p className="text-sm text-text-secondary">
          Enter the new patient&apos;s personal, contact, medical and insurance information.
        </p>
      </div>

      <PatientRegistrationForm />
    </div>
  );
}
