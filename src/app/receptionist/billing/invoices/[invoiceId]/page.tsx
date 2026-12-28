import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { InvoiceDetail, invoiceMetadata } from "@/components/billing/InvoiceDetail";

export async function generateMetadata({ params }: PageProps<"/receptionist/billing/invoices/[invoiceId]">): Promise<Metadata> {
  return invoiceMetadata({ invoiceId: (await params).invoiceId, role: "RECEPTIONIST" });
}

export default async function InvoicePage({ params }: PageProps<"/receptionist/billing/invoices/[invoiceId]">) {
  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/receptionist/billing"
        className="touch-link w-fit gap-1.5 rounded-[var(--radius-sm)] text-sm font-medium text-text-secondary hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All invoices
      </Link>
      <InvoiceDetail invoiceId={(await params).invoiceId} role="RECEPTIONIST" basePath="/receptionist" />
    </div>
  );
}
