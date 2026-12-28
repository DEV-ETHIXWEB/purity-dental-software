import { NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { InvoicePdfDocument } from "@/components/dentist/InvoicePdfDocument";
import { hasPermission } from "@/lib/auth/permissions";
import { getCurrentSession } from "@/lib/auth/session";
import { invoiceNumber } from "@/lib/billing-format";
import { getInvoiceById } from "@/lib/data/billing";
import { getPracticeDetails } from "@/lib/data/organization";
import { getPatientForUser } from "@/lib/data/patients";
import { DEFAULT_CLINIC_TIMEZONE } from "@/lib/datetime";

/** An invoice as a PDF: for staff who can see billing, and for patients their own. */
export async function GET(_request: Request, { params }: RouteContext<"/api/invoices/[invoiceId]/pdf">) {
  const session = await getCurrentSession();
  if (!session) return new NextResponse("Unauthorized", { status: 401 });
  const { user } = session;

  let ownPatientId: string | undefined;
  if (user.role === "PATIENT") {
    ownPatientId = (await getPatientForUser(user.id))?.id;
    if (!ownPatientId) return new NextResponse("Forbidden", { status: 403 });
  } else if (!hasPermission(user, "billing.view")) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const { invoiceId } = await params;
  const [invoice, practice] = await Promise.all([
    getInvoiceById(user.organizationId, invoiceId, ownPatientId),
    getPracticeDetails(user.organizationId),
  ]);
  if (!invoice || !practice) return new NextResponse("Invoice not found", { status: 404 });

  // Called as a plain function: `renderToBuffer` wants the <Document> element itself.
  const buffer = await renderToBuffer(
    InvoicePdfDocument({ invoice, timeZone: practice.timezone ?? DEFAULT_CLINIC_TIMEZONE, practice }),
  );
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${invoiceNumber(invoice)}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
