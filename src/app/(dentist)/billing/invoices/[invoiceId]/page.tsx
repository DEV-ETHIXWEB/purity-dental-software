import type { Metadata } from "next";
import { InvoiceDetail, invoiceMetadata } from "@/components/billing/InvoiceDetail";

export async function generateMetadata({ params }: PageProps<"/billing/invoices/[invoiceId]">): Promise<Metadata> {
  return invoiceMetadata({ invoiceId: (await params).invoiceId, role: "DENTIST" });
}

export default async function InvoicePage({ params }: PageProps<"/billing/invoices/[invoiceId]">) {
  return (
    <InvoiceDetail invoiceId={(await params).invoiceId} role="DENTIST" basePath="" heading="h2" />
  );
}
