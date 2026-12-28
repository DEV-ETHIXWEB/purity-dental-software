import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import { formatCentsAsCurrency, invoiceNumber } from "@/lib/billing-format";
import { patientFullName } from "@/lib/patient-format";
import { PAYMENT_METHOD_LABEL, subtotalOf } from "@/lib/invoice-rules";
import type { InvoiceStatus } from "@/generated/prisma/client";
import type { InvoiceWithDetails } from "@/lib/data/billing";
import { formatCalendarDate, formatClinicDate } from "@/lib/datetime";

const styles = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: "Helvetica", color: "#111827" },
  header: { flexDirection: "row", justifyContent: "space-between", marginBottom: 24 },
  clinicName: { fontSize: 18, fontWeight: 700, marginBottom: 4 },
  clinicContact: { fontSize: 9, color: "#52606D", marginBottom: 2 },
  invoiceNumber: { fontSize: 12, color: "#6b7280" },
  metaRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 2 },
  metaLabel: { color: "#6b7280" },
  section: { marginBottom: 16 },
  sectionLabel: { color: "#6b7280", marginBottom: 2 },
  tableHeaderRow: {
    flexDirection: "row",
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#111827",
    fontWeight: 700,
  },
  tableRow: {
    flexDirection: "row",
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  colDescription: { flex: 3 },
  colTooth: { flex: 1.6 },
  colQty: { flex: 0.6, textAlign: "right" },
  colAmount: { flex: 1, textAlign: "right" },
  totalsBlock: { marginTop: 16, alignSelf: "flex-end", width: 220 },
  totalsRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4 },
  totalDueRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: "#111827",
  },
  totalDueLabel: { fontWeight: 700 },
  totalDueValue: { fontWeight: 700 },
});

const STATUS_LABEL: Record<InvoiceStatus, string> = {
  DRAFT: "Draft",
  PENDING: "Payment due",
  OVERDUE: "Overdue",
  PAID: "Paid",
  VOID: "Void",
};

/** The invoice a patient keeps, and their receipt once it's paid. Rendered on the server by the PDF route. */
export function InvoicePdfDocument({
  invoice,
  timeZone,
  practice,
}: {
  invoice: InvoiceWithDetails;
  /** The practice's timezone — this renders in a Route Handler, outside any portal shell. */
  timeZone: string;
  /** The practice's own details, from Admin > Practice. */
  practice: {
    name: string;
    phone: string | null;
    email: string | null;
    addressLine: string | null;
  };
}) {
  const subtotalCents = subtotalOf(invoice.lineItems);
  const paidAt = invoice.status === "PAID" ? invoice.paidAt : null;

  return (
    <Document title={invoiceNumber(invoice)}>
      <Page size="LETTER" style={styles.page}>
        <View style={styles.header}>
          <View>
            <Text style={styles.clinicName}>{practice.name}</Text>
            {/* Only the lines the practice has actually filled in. */}
            {practice.addressLine ? (
              <Text style={styles.clinicContact}>{practice.addressLine}</Text>
            ) : null}
            {[practice.phone, practice.email].filter(Boolean).length > 0 ? (
              <Text style={styles.clinicContact}>
                {[practice.phone, practice.email].filter(Boolean).join(" · ")}
              </Text>
            ) : null}
            <Text style={styles.invoiceNumber}>Invoice {invoiceNumber(invoice)}</Text>
          </View>
          <View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Status: </Text>
              <Text>{STATUS_LABEL[invoice.status]}</Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Issued: </Text>
              <Text>{formatClinicDate(invoice.issuedAt, timeZone)}</Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>{paidAt ? "Paid: " : "Due: "}</Text>
              <Text>{formatClinicDate(paidAt ?? invoice.dueAt, timeZone)}</Text>
            </View>
            {invoice.paymentMethod && (
              <View style={styles.metaRow}>
                <Text style={styles.metaLabel}>Paid by: </Text>
                <Text>{PAYMENT_METHOD_LABEL[invoice.paymentMethod]}</Text>
              </View>
            )}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Billed to</Text>
          <Text>
            {patientFullName(invoice.patient)}, born {formatCalendarDate(invoice.patient.dateOfBirth)}
          </Text>
          {invoice.provider && (
            <Text style={{ marginTop: 4 }}>Provider: {invoice.provider.name}</Text>
          )}
        </View>

        <View>
          <View style={styles.tableHeaderRow}>
            <Text style={styles.colDescription}>Description</Text>
            <Text style={styles.colTooth}>Code / Tooth</Text>
            <Text style={styles.colQty}>Qty</Text>
            <Text style={styles.colAmount}>Amount</Text>
          </View>
          {invoice.lineItems.map((item) => (
            <View style={styles.tableRow} key={item.id}>
              <Text style={styles.colDescription}>{item.description}</Text>
              <Text style={styles.colTooth}>{[item.procedureCode, item.tooth, item.quadrant].filter(Boolean).join(" · ") || "—"}</Text>
              <Text style={styles.colQty}>{item.quantity}</Text>
              <Text style={styles.colAmount}>{formatCentsAsCurrency(item.unitPriceCents * item.quantity)}</Text>
            </View>
          ))}
        </View>

        <View style={styles.totalsBlock}>
          <View style={styles.totalsRow}>
            <Text>Subtotal</Text>
            <Text>{formatCentsAsCurrency(subtotalCents)}</Text>
          </View>
          {invoice.insuranceAdjustmentCents > 0 && (
            <View style={styles.totalsRow}>
              <Text>Insurance covers</Text>
              <Text>-{formatCentsAsCurrency(invoice.insuranceAdjustmentCents)}</Text>
            </View>
          )}
          <View style={styles.totalsRow}>
            <Text>Tax</Text>
            <Text>{formatCentsAsCurrency(invoice.taxCents)}</Text>
          </View>
          <View style={styles.totalDueRow}>
            <Text style={styles.totalDueLabel}>{paidAt ? "Paid" : "Total due"}</Text>
            <Text style={styles.totalDueValue}>{formatCentsAsCurrency(invoice.totalCents)}</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}
