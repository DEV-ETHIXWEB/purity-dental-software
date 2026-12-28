import type { InvoicePaymentMethod } from "@/generated/prisma/client";

/**
 * What a valid invoice looks like and how it adds up.
 *
 * Pure and client-safe: the forms use these to show the total while someone
 * types, and the server uses the same functions to decide what is saved.
 */

export interface InvoiceLineInput {
  description: string;
  procedureCode?: string;
  /** Tooth number/quadrant this line applies to, e.g. "#14" / "Upper Left". */
  tooth?: string;
  quadrant?: string;
  quantity: number;
  unitPriceCents: number;
}

export const MAX_INVOICE_LINES = 50;
export const MAX_LINE_QUANTITY = 100;
/** $100,000 for one item, and $1,000,000 for a whole invoice. */
export const MAX_UNIT_PRICE_CENTS = 10_000_000;
const MAX_SUBTOTAL_CENTS = 100_000_000;
export const INVOICE_NOTES_MAX = 2000;

/** Days a patient has to pay before an invoice counts as overdue. */
export const PAYMENT_TERM_DAYS = 14;

/** Reads "120", "$1,250.50" or "1250.5" as cents. Null when it isn't an amount of money. */
export function parseMoney(text: string): number | null {
  const cleaned = text.trim().replace(/^\$\s*/, "").replace(/,(?=\d{3}(\D|$))/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

export function subtotalOf(lines: Pick<InvoiceLineInput, "quantity" | "unitPriceCents">[]): number {
  return lines.reduce((sum, line) => sum + line.quantity * line.unitPriceCents, 0);
}

export interface InvoiceTotals {
  subtotalCents: number;
  insuranceAdjustmentCents: number;
  taxCents: number;
  totalCents: number;
}

/** Insurance comes off first, and tax is charged on what is left. */
export function invoiceTotals(
  subtotalCents: number,
  insuranceCents: number,
  taxRateBps: number,
): InvoiceTotals {
  const taxCents = Math.round(((subtotalCents - insuranceCents) * taxRateBps) / 10_000);
  return {
    subtotalCents,
    insuranceAdjustmentCents: insuranceCents,
    taxCents,
    totalCents: subtotalCents - insuranceCents + taxCents,
  };
}

const text = (value: unknown, max: number): string | undefined =>
  typeof value === "string" ? value.trim().slice(0, max) || undefined : undefined;

/** Checks what a form sent. Returns cleaned lines, or why they can't be billed. */
export function checkInvoice(
  input: { lines: unknown; insuranceCents: unknown },
): { ok: true; lines: InvoiceLineInput[]; insuranceCents: number } | { ok: false; error: string } {
  const fail = (error: string) => ({ ok: false, error: error[0].toUpperCase() + error.slice(1) }) as const;
  if (!Array.isArray(input.lines) || input.lines.length === 0) return fail("Add at least one item.");
  if (input.lines.length > MAX_INVOICE_LINES) {
    return fail(`An invoice can have up to ${MAX_INVOICE_LINES} items.`);
  }

  const lines: InvoiceLineInput[] = [];
  for (const [index, raw] of input.lines.entries()) {
    const line = (raw ?? {}) as Record<string, unknown>;
    const where = input.lines.length > 1 ? `Item ${index + 1}: ` : "";
    const description = text(line.description, 200);
    const { quantity, unitPriceCents } = line;
    if (!description) return fail(`${where}add a description.`);
    if (!Number.isInteger(quantity) || (quantity as number) < 1 || (quantity as number) > MAX_LINE_QUANTITY) {
      return fail(`${where}the quantity must be a whole number from 1 to ${MAX_LINE_QUANTITY}.`);
    }
    if (
      !Number.isInteger(unitPriceCents) ||
      (unitPriceCents as number) < 0 ||
      (unitPriceCents as number) > MAX_UNIT_PRICE_CENTS
    ) {
      return fail(`${where}enter a price of $0.00 or more.`);
    }
    lines.push({
      description,
      procedureCode: text(line.procedureCode, 20),
      tooth: text(line.tooth, 20),
      quadrant: text(line.quadrant, 40),
      quantity: quantity as number,
      unitPriceCents: unitPriceCents as number,
    });
  }

  const subtotal = subtotalOf(lines);
  if (subtotal <= 0) return fail("The invoice total must be more than $0.00.");
  if (subtotal > MAX_SUBTOTAL_CENTS) return fail("That invoice is too large. Please check the prices.");

  const insuranceCents = input.insuranceCents ?? 0;
  if (!Number.isInteger(insuranceCents) || (insuranceCents as number) < 0) {
    return fail("Enter the insurance amount as $0.00 or more.");
  }
  if ((insuranceCents as number) > subtotal) {
    return fail("Insurance can't cover more than the invoice.");
  }
  return { ok: true, lines, insuranceCents: insuranceCents as number };
}

/** How a payment taken at the practice can be recorded. */
export const PAYMENT_METHODS = [
  { value: "CARD", label: "Card" },
  { value: "CASH", label: "Cash" },
  { value: "CHECK", label: "Check" },
  { value: "HSA", label: "HSA or FSA card" },
  { value: "CARECREDIT", label: "CareCredit" },
  { value: "OTHER", label: "Other" },
] as const satisfies readonly { value: InvoicePaymentMethod; label: string }[];

export type RecordablePaymentMethod = (typeof PAYMENT_METHODS)[number]["value"];

export function isRecordablePaymentMethod(value: unknown): value is RecordablePaymentMethod {
  return PAYMENT_METHODS.some((method) => method.value === value);
}

export const PAYMENT_METHOD_LABEL: Record<InvoicePaymentMethod, string> = {
  VISA: "Visa",
  MASTERCARD: "Mastercard",
  CARECREDIT: "CareCredit",
  HSA: "HSA or FSA card",
  CASH: "Cash",
  CARD: "Card",
  CHECK: "Check",
  ONLINE: "Paid online",
  OTHER: "Other",
};
