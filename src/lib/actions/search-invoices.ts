"use server";

import { AuthorizationError, requirePermission } from "@/lib/auth/authorize";
import { findInvoices, type InvoicePage } from "@/lib/data/billing";

/** A filtered or later page of invoices, for the list beside an open invoice. */
export async function searchInvoices(params: {
  q: string;
  status: string;
  page: number;
}): Promise<InvoicePage | null> {
  try {
    const { user } = await requirePermission("billing.view");
    return await findInvoices(user.organizationId, {
      q: String(params.q),
      status: String(params.status),
      page: String(params.page),
    });
  } catch (error) {
    if (error instanceof AuthorizationError) return null;
    throw error;
  }
}
