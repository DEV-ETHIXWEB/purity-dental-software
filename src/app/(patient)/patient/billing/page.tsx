import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePageRole } from "@/lib/auth/require-portal";
import { listOwnInvoices, patientBillingOverview } from "@/lib/data/billing";
import { getPracticeDetails } from "@/lib/data/organization";
import { getPatientForUser } from "@/lib/data/patients";
import { DEFAULT_CLINIC_TIMEZONE } from "@/lib/datetime";
import { confirmReturn, onlinePaymentsEnabled } from "@/lib/payments";
import { PatientBillingView } from "./PatientBillingView";

export const metadata: Metadata = {
  title: "Bills",
  description: "Your balance, insurance coverage, invoices and payment history.",
};

export default async function PatientBillingPage({ searchParams }: PageProps<"/patient/billing">) {
  const { user } = await requirePageRole(["PATIENT"]);
  const patient = await getPatientForUser(user.id);
  if (!patient) notFound();

  // Back from paying: checked with Stripe first, so the lists below already include the payment.
  const { payment } = await searchParams;
  const isPaid = typeof payment === "string" ? await confirmReturn(patient.id, payment) : null;

  const practice = await getPracticeDetails(user.organizationId);
  const [invoices, overview] = await Promise.all([
    listOwnInvoices(user.organizationId, patient.id),
    patientBillingOverview(user.organizationId, patient.id, practice?.timezone ?? DEFAULT_CLINIC_TIMEZONE),
  ]);
  if (!overview) notFound();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-text-primary">Bills</h1>
        <p className="text-sm text-text-secondary">Your payments and insurance in one place.</p>
      </div>

      {isPaid !== null && (
        <p
          role="status"
          className={`rounded-[var(--radius-lg)] px-4 py-3 text-sm font-medium ${
            isPaid ? "bg-success-bg text-success-text" : "bg-warning-bg text-warning-text"
          }`}
        >
          {isPaid
            ? "Payment received. Thank you."
            : "We haven't had confirmation of your payment yet. If you paid, it will show here within a few minutes."}
        </p>
      )}

      <PatientBillingView
        invoices={invoices}
        overview={overview}
        canPayOnline={onlinePaymentsEnabled()}
        contact={{ canMessage: patient.canMessageCareTeam, phone: practice?.phone ?? null }}
      />
    </div>
  );
}
