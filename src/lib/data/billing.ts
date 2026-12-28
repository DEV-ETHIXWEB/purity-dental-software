import "server-only";
import { cache } from "react";
import { prisma, type Tx } from "@/lib/prisma";
import type {
  Invoice,
  InvoiceLineItem,
  InvoicePaymentMethod,
  InvoiceStatus,
  Patient,
  Prisma,
} from "@/generated/prisma/client";
import { FIRST_INVOICE_NUMBER } from "@/lib/billing-format";
import { PATIENT_SUMMARY_SELECT, type PatientSummary } from "@/lib/patient-format";
import { patientSearch } from "@/lib/data/patients";
import { clinicTimeZone } from "@/lib/data/organization";
import { clinicParts, clinicStartOfDay, instantFromClinicWallClock } from "@/lib/datetime";
import { PAYMENT_TERM_DAYS, invoiceTotals, subtotalOf, type InvoiceLineInput } from "@/lib/invoice-rules";
import { PROVIDER_SELECT, type Provider } from "@/lib/provider";

/**
 * Billing queries and writes. `Invoice.totalCents` and `Patient.balanceCents`
 * are stored totals, so every write that changes what is owed updates both in
 * one transaction, and every read trusts them.
 *
 * Pure helpers live in `@/lib/billing-format` and `@/lib/invoice-rules`,
 * because this module is `"server-only"`.
 */

/** One invoice in full, for the staff screens and the PDF. */
export type InvoiceWithDetails = Omit<Invoice, "submissionId" | "checkoutSessionId"> & {
  lineItems: InvoiceLineItem[];
  patient: PatientSummary;
  provider: Provider | null;
};

/** What an invoice list shows. */
const INVOICE_ROW_SELECT = {
  id: true,
  invoiceSeq: true,
  status: true,
  issuedAt: true,
  totalCents: true,
  paymentMethod: true,
  patient: { select: { id: true, firstName: true, lastName: true, photoUrl: true } },
} as const;

export type InvoiceRow = Pick<
  Invoice,
  "id" | "invoiceSeq" | "status" | "issuedAt" | "totalCents" | "paymentMethod"
> & { patient: Pick<Patient, "id" | "firstName" | "lastName" | "photoUrl"> };

/** What a patient sees of their own bill. Staff notes on it stay with the practice. */
const PATIENT_INVOICE_SELECT = {
  id: true,
  invoiceSeq: true,
  status: true,
  issuedAt: true,
  dueAt: true,
  paidAt: true,
  totalCents: true,
  insuranceAdjustmentCents: true,
  taxCents: true,
  paymentMethod: true,
  lineItems: { select: { id: true, description: true, quantity: true, unitPriceCents: true } },
} as const;

export type PatientInvoice = Pick<
  Invoice,
  | "id"
  | "invoiceSeq"
  | "status"
  | "issuedAt"
  | "dueAt"
  | "paidAt"
  | "totalCents"
  | "insuranceAdjustmentCents"
  | "taxCents"
  | "paymentMethod"
> & { lineItems: Pick<InvoiceLineItem, "id" | "description" | "quantity" | "unitPriceCents">[] };

/** Still waiting for money. */
const UNPAID = ["PENDING", "OVERDUE"] as const;

/**
 * Turns unpaid invoices past their due date into OVERDUE.
 *
 * Run before anything reads invoices rather than only on a schedule, so the
 * lists are right even if the daily job never runs. An invoice due today isn't
 * late yet: it turns over when the practice's next day starts.
 */
export const refreshOverdueInvoices = cache(async (organizationId: string): Promise<void> => {
  const timeZone = await clinicTimeZone(organizationId);
  await prisma.invoice.updateMany({
    where: {
      organizationId,
      status: "PENDING",
      dueAt: { lt: clinicStartOfDay(new Date(), timeZone) },
    },
    data: { status: "OVERDUE" },
  });
});

export type InvoiceStatusFilter = InvoiceStatus | "ALL";
const INVOICE_FILTERS: InvoiceStatusFilter[] = ["ALL", "PENDING", "OVERDUE", "PAID", "VOID"];
const INVOICES_PAGE_SIZE = 20;

export interface InvoicePage {
  invoices: InvoiceRow[];
  query: string;
  status: InvoiceStatusFilter;
  /** How many match the search in each status, for the filters. */
  counts: Record<InvoiceStatusFilter, number>;
  page: number;
  pageCount: number;
}

/** Invoices by number ("INV-1023" or "1023") or patient, newest first. */
export async function findInvoices(
  organizationId: string,
  /** Straight from the address: `?q=`, `?status=` and `?page=`. */
  params: Record<string, string | string[] | undefined>,
): Promise<InvoicePage> {
  await refreshOverdueInvoices(organizationId);
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const status = INVOICE_FILTERS.find((s) => s === params.status) ?? "ALL";
  const number = /^(?:inv-?)?(\d{1,9})$/i.exec(query);
  const matching: Prisma.InvoiceWhereInput = {
    organizationId,
    ...(number
      ? { invoiceSeq: Number(number[1]) - FIRST_INVOICE_NUMBER }
      : query
        ? { patient: patientSearch(query) }
        : {}),
  };

  const groups = await prisma.invoice.groupBy({ by: ["status"], where: matching, _count: { _all: true } });
  const counts: InvoicePage["counts"] = { ALL: 0, DRAFT: 0, PENDING: 0, OVERDUE: 0, PAID: 0, VOID: 0 };
  for (const group of groups) {
    counts[group.status] = group._count._all;
    counts.ALL += group._count._all;
  }

  const pageCount = Math.max(1, Math.ceil(counts[status] / INVOICES_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(Number(params.page)) || 1), pageCount);
  const invoices = await prisma.invoice.findMany({
    where: { ...matching, ...(status === "ALL" ? {} : { status }) },
    select: INVOICE_ROW_SELECT,
    orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * INVOICES_PAGE_SIZE,
    take: INVOICES_PAGE_SIZE,
  });
  return { invoices, query, status, counts, page, pageCount };
}

/** The latest invoices, for the billing overview. */
export async function recentInvoices(organizationId: string, take = 5): Promise<InvoiceRow[]> {
  await refreshOverdueInvoices(organizationId);
  return prisma.invoice.findMany({
    where: { organizationId },
    select: INVOICE_ROW_SELECT,
    orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
    take,
  });
}

/** One patient's invoices, for staff looking at their record. */
export async function invoicesForPatient(organizationId: string, patientId: string): Promise<InvoiceRow[]> {
  await refreshOverdueInvoices(organizationId);
  return prisma.invoice.findMany({
    where: { organizationId, patientId },
    select: INVOICE_ROW_SELECT,
    orderBy: { issuedAt: "desc" },
  });
}

/** The signed-in patient's own bills. One raised by mistake and voided is left out. */
export async function listOwnInvoices(organizationId: string, patientId: string): Promise<PatientInvoice[]> {
  await refreshOverdueInvoices(organizationId);
  return prisma.invoice.findMany({
    where: { organizationId, patientId, status: { in: ["PENDING", "OVERDUE", "PAID"] } },
    select: PATIENT_INVOICE_SELECT,
    orderBy: { issuedAt: "desc" },
  });
}

/** One invoice. `patientId` limits it to that patient's own, for the patient portal. */
export async function getInvoiceById(
  organizationId: string,
  id: string,
  patientId?: string,
): Promise<InvoiceWithDetails | null> {
  await refreshOverdueInvoices(organizationId);
  return prisma.invoice.findFirst({
    where: { id, organizationId, ...(patientId ? { patientId, status: { notIn: ["DRAFT", "VOID"] } } : {}) },
    omit: { submissionId: true, checkoutSessionId: true },
    include: {
      lineItems: true,
      patient: { select: PATIENT_SUMMARY_SELECT },
      provider: { select: PROVIDER_SELECT },
    },
  });
}

export interface BillingMetric {
  value: number;
  /** % change against last month. Null when last month was zero, which has no percentage. */
  deltaPct: number | null;
}

export interface BillingSummary {
  /** Everything billed so far. Its change compares what was billed this month and last. */
  totalRevenue: BillingMetric;
  /** Unpaid now, against what was unpaid when this month began. */
  outstanding: BillingMetric;
  /** Late now, against what was late when this month began. */
  overdue: BillingMetric;
  /** Money received this month, against last month. */
  collectedThisMonth: BillingMetric;
  /** Everything received so far. `collectedCents + outstanding = totalRevenue`. */
  collectedCents: number;
  collectionRate: number;
}

/** The instant a month starts on the practice's clock. `monthsAgo` 0 is this month, -1 the next. */
function monthStart(timeZone: string, monthsAgo: number, now = new Date()): Date {
  const { year, month } = clinicParts(now, timeZone);
  const first = new Date(Date.UTC(year, month - 1 - monthsAgo, 1));
  return instantFromClinicWallClock(first.getUTCFullYear(), first.getUTCMonth() + 1, 1, 0, 0, timeZone);
}

function deltaPct(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** Billing KPIs, computed server-side so cards always reconcile: totalRevenue = collected + outstanding. */
export async function billingSummary(organizationId: string): Promise<BillingSummary> {
  await refreshOverdueInvoices(organizationId);
  const timeZone = await clinicTimeZone(organizationId);
  const thisMonth = monthStart(timeZone, 0);
  const lastMonth = monthStart(timeZone, 1);

  const sum = async (where: object) =>
    (await prisma.invoice.aggregate({ where: { organizationId, ...where }, _sum: { totalCents: true } }))
      ._sum.totalCents ?? 0;
  const counted = { status: { in: ["PAID", ...UNPAID] } };
  /** Issued before this month, and either still unpaid or paid since. */
  const unpaidAtMonthStart = {
    issuedAt: { lt: thisMonth },
    OR: [{ status: { in: [...UNPAID] } }, { status: "PAID", paidAt: { gte: thisMonth } }],
  };

  const [
    collectedCents,
    outstanding,
    overdue,
    billedThisMonth,
    billedLastMonth,
    receivedThisMonth,
    receivedLastMonth,
    outstandingBefore,
    overdueBefore,
  ] = await Promise.all([
    sum({ status: "PAID" }),
    sum({ status: { in: [...UNPAID] } }),
    sum({ status: "OVERDUE" }),
    sum({ ...counted, issuedAt: { gte: thisMonth } }),
    sum({ ...counted, issuedAt: { gte: lastMonth, lt: thisMonth } }),
    sum({ status: "PAID", paidAt: { gte: thisMonth } }),
    sum({ status: "PAID", paidAt: { gte: lastMonth, lt: thisMonth } }),
    sum(unpaidAtMonthStart),
    sum({ ...unpaidAtMonthStart, dueAt: { lt: thisMonth } }),
  ]);

  const totalRevenue = collectedCents + outstanding;
  return {
    totalRevenue: { value: totalRevenue, deltaPct: deltaPct(billedThisMonth, billedLastMonth) },
    outstanding: { value: outstanding, deltaPct: deltaPct(outstanding, outstandingBefore) },
    overdue: { value: overdue, deltaPct: deltaPct(overdue, overdueBefore) },
    collectedThisMonth: {
      value: receivedThisMonth,
      deltaPct: deltaPct(receivedThisMonth, receivedLastMonth),
    },
    collectedCents,
    collectionRate: totalRevenue > 0 ? Math.round((collectedCents / totalRevenue) * 100) : 0,
  };
}

/**
 * Money per month for the Cashflow Trend chart: received in the month it was
 * paid, and still unpaid in the month it was billed. "thisYear" is January to
 * December, future months included; "last12Months" ends with this month.
 */
export async function cashflowTrend(
  organizationId: string,
  range: "thisYear" | "last12Months" = "thisYear",
): Promise<{ month: string; collected: number; outstanding: number }[]> {
  const timeZone = await clinicTimeZone(organizationId);
  const today = clinicParts(new Date(), timeZone);
  const firstMonthsAgo = range === "thisYear" ? today.month - 1 : 11;

  // Day 15 at noon: always inside the month, whatever the time zone.
  const months = Array.from({ length: 12 }, (_, i) => {
    const date = new Date(Date.UTC(today.year, today.month - 1 - firstMonthsAgo + i, 15, 12));
    return {
      key: `${date.getUTCFullYear()}-${date.getUTCMonth() + 1}`,
      month: date.toLocaleString("en-US", { month: "short", timeZone: "UTC" }),
      collected: 0,
      outstanding: 0,
    };
  });
  const within = {
    gte: monthStart(timeZone, firstMonthsAgo),
    lt: monthStart(timeZone, firstMonthsAgo - 12),
  };

  const invoices = await prisma.invoice.findMany({
    where: {
      organizationId,
      OR: [
        { status: "PAID", paidAt: within },
        { status: { in: [...UNPAID] }, issuedAt: within },
      ],
    },
    select: { issuedAt: true, paidAt: true, status: true, totalCents: true },
  });

  const byKey = new Map(months.map((m) => [m.key, m]));
  for (const invoice of invoices) {
    const paid = invoice.status === "PAID";
    const { year, month } = clinicParts((paid && invoice.paidAt) || invoice.issuedAt, timeZone);
    const bucket = byKey.get(`${year}-${month}`);
    if (bucket) bucket[paid ? "collected" : "outstanding"] += invoice.totalCents / 100;
  }
  return months.map(({ month, collected, outstanding }) => ({ month, collected, outstanding }));
}

/** Outstanding (PENDING/OVERDUE) balance grouped by days-since-issued bucket. */
export async function outstandingByAge(
  organizationId: string,
): Promise<{ bucket: string; amountCents: number }[]> {
  await refreshOverdueInvoices(organizationId);
  const invoices = await prisma.invoice.findMany({
    where: { organizationId, status: { in: ["PENDING", "OVERDUE"] } },
    select: { issuedAt: true, totalCents: true },
  });

  const now = Date.now();
  const buckets = { "0-30 days": 0, "31-60 days": 0, "60+ days": 0 };
  for (const inv of invoices) {
    const ageDays = (now - inv.issuedAt.getTime()) / 86_400_000;
    if (ageDays <= 30) buckets["0-30 days"] += inv.totalCents;
    else if (ageDays <= 60) buckets["31-60 days"] += inv.totalCents;
    else buckets["60+ days"] += inv.totalCents;
  }

  return Object.entries(buckets).map(([bucket, amountCents]) => ({ bucket, amountCents }));
}

export interface NewInvoice {
  organizationId: string;
  patientId: string;
  /** The clinician who did the work, when there is one. */
  providerId: string | null;
  /** Already checked by `checkInvoice`. */
  lines: InvoiceLineInput[];
  insuranceCents: number;
  notes?: string;
  submissionId: string;
}

/**
 * Raises an invoice and adds it to what the patient owes, in the caller's
 * transaction so the two can't come apart. One insurance covers in full is
 * settled from the start, since there is nothing left to collect.
 */
export async function createInvoice(tx: Tx, params: NewInvoice): Promise<Invoice> {
  // Also proves the patient belongs to this practice.
  const patient = await tx.patient.findFirstOrThrow({
    where: { id: params.patientId, organizationId: params.organizationId },
    select: { id: true, organization: { select: { taxRateBps: true } } },
  });
  const { insuranceAdjustmentCents, taxCents, totalCents } = invoiceTotals(
    subtotalOf(params.lines),
    params.insuranceCents,
    patient.organization.taxRateBps,
  );
  const issuedAt = new Date();

  const invoice = await tx.invoice.create({
    data: {
      organizationId: params.organizationId,
      patientId: patient.id,
      providerId: params.providerId,
      submissionId: params.submissionId,
      status: totalCents === 0 ? "PAID" : "PENDING",
      paidAt: totalCents === 0 ? issuedAt : null,
      issuedAt,
      dueAt: new Date(issuedAt.getTime() + PAYMENT_TERM_DAYS * 86_400_000),
      insuranceAdjustmentCents,
      taxCents,
      totalCents,
      notes: params.notes || undefined,
      lineItems: { create: params.lines },
    },
  });
  await tx.patient.update({
    where: { id: patient.id },
    data: { balanceCents: { increment: totalCents } },
  });
  return invoice;
}

/** The invoice this form submission already raised, if it arrived before. */
export async function findSubmittedInvoice(organizationId: string, submissionId: string) {
  return prisma.invoice.findFirst({
    where: { submissionId, organizationId },
    select: { id: true, patientId: true },
  });
}

export type SettleOutcome = "settled" | "already-settled" | "not-found";

/**
 * Records that an unpaid invoice has been paid, and takes it off the balance.
 *
 * The status is part of the match, so of two payments arriving together only
 * one is recorded and the balance drops once.
 */
export async function settleInvoice(params: {
  organizationId: string;
  invoiceId: string;
  method: InvoicePaymentMethod;
  onlinePaymentId?: string;
}): Promise<SettleOutcome> {
  return prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findFirst({
      where: { id: params.invoiceId, organizationId: params.organizationId },
      select: { patientId: true, totalCents: true },
    });
    if (!invoice) return "not-found";
    const { count } = await tx.invoice.updateMany({
      where: { id: params.invoiceId, status: { in: [...UNPAID] } },
      data: {
        status: "PAID",
        paidAt: new Date(),
        paymentMethod: params.method,
        onlinePaymentId: params.onlinePaymentId,
      },
    });
    if (count === 0) return "already-settled";
    await tx.patient.update({
      where: { id: invoice.patientId },
      data: { balanceCents: { decrement: invoice.totalCents } },
    });
    return "settled";
  });
}

/**
 * Cancels an unpaid invoice raised by mistake. It stays on file as void and
 * stops counting towards what the patient owes.
 */
export async function voidUnpaidInvoice(organizationId: string, invoiceId: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.invoice.updateMany({
      where: { id: invoiceId, organizationId, status: { in: [...UNPAID] } },
      data: { status: "VOID" },
    });
    if (count === 0) return false;
    const invoice = await tx.invoice.findUniqueOrThrow({
      where: { id: invoiceId },
      select: { patientId: true, totalCents: true },
    });
    await tx.patient.update({
      where: { id: invoice.patientId },
      data: { balanceCents: { decrement: invoice.totalCents } },
    });
    return true;
  });
}

/**
 * Takes back a payment recorded by mistake. Not for online payments: that
 * money really arrived, and is returned through the payment provider.
 */
export async function reopenPaidInvoice(organizationId: string, invoiceId: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.invoice.updateMany({
      where: {
        id: invoiceId,
        organizationId,
        status: "PAID",
        onlinePaymentId: null,
        totalCents: { gt: 0 },
      },
      data: { status: "PENDING", paidAt: null, paymentMethod: null, paymentMethodLast4: null },
    });
    if (count === 0) return false;
    const invoice = await tx.invoice.findUniqueOrThrow({
      where: { id: invoiceId },
      select: { patientId: true, totalCents: true },
    });
    await tx.patient.update({
      where: { id: invoice.patientId },
      data: { balanceCents: { increment: invoice.totalCents } },
    });
    return true;
  });
}

export interface PatientBillingOverview {
  /** Outstanding balance in cents — the authoritative `Patient.balanceCents`. */
  amountDueCents: number;
  /** Due date of the earliest unsettled invoice, or null when nothing is owed. */
  nextDueAt: Date | null;
  /** Whether any unsettled invoice is already past its due date. */
  hasOverdue: boolean;
  /**
   * The part of `amountDueCents` that is genuinely past due.
   *
   * The Bills page used to stamp "Overdue since <date>" across the whole
   * balance whenever any single invoice had slipped — so a patient owing
   * $267.21, of which only $180 was late, was told the entire amount was
   * overdue. Now the two are separate numbers.
   */
  overdueCents: number;
  /** Due date of the earliest genuinely-overdue invoice, or null when none is. */
  overdueSince: Date | null;
  insurance: {
    provider: string | null;
    plan: string | null;
    /** Annual maximum in cents, or null when the plan's cap isn't on file. */
    annualMaxCents: number | null;
    /** Insurance-covered amount on invoices issued this calendar year. */
    usedCents: number;
    /** `annualMaxCents - usedCents`, floored at 0. Null when there's no cap on file. */
    remainingCents: number | null;
    /** 0-100, rounded. Null when there's no cap to measure against. */
    usedPct: number | null;
  };
}

/**
 * Everything the Patient portal's Bills page needs above its invoice list.
 *
 * Insurance usage is summed from this year's invoices rather than stored on
 * the patient, so it can't drift out of step with the invoices it's derived
 * from. `Patient.insuranceAnnualMaxCents` is the only stored half, and when
 * it's absent the caller still gets `usedCents` — just no cap, remainder or
 * percentage to render a progress bar from.
 */
export async function patientBillingOverview(
  organizationId: string,
  patientId: string,
  timeZone: string,
): Promise<PatientBillingOverview | null> {
  await refreshOverdueInvoices(organizationId);
  const patient = await prisma.patient.findFirst({
    where: { id: patientId, organizationId },
    select: { insuranceProvider: true, insurancePlan: true, insuranceAnnualMaxCents: true },
  });
  if (!patient) return null;

  const { year } = clinicParts(new Date(), timeZone);
  const yearStart = instantFromClinicWallClock(year, 1, 1, 0, 0, timeZone);

  const [unsettled, coveredThisYear] = await Promise.all([
    prisma.invoice.findMany({
      where: { organizationId, patientId, status: { in: ["PENDING", "OVERDUE"] } },
      orderBy: { dueAt: "asc" },
      select: { dueAt: true, status: true, totalCents: true },
    }),
    prisma.invoice.aggregate({
      where: { organizationId, patientId, status: { not: "VOID" }, issuedAt: { gte: yearStart } },
      _sum: { insuranceAdjustmentCents: true },
    }),
  ]);

  const annualMaxCents = patient.insuranceAnnualMaxCents;
  const usedCents = coveredThisYear._sum.insuranceAdjustmentCents ?? 0;

  const overdueInvoices = unsettled.filter((i) => i.status === "OVERDUE");
  const overdueCents = overdueInvoices.reduce((sum, i) => sum + i.totalCents, 0);

  return {
    // Added up from the bills themselves, so it always matches the list under it.
    amountDueCents: unsettled.reduce((sum, i) => sum + i.totalCents, 0),
    nextDueAt: unsettled[0]?.dueAt ?? null,
    hasOverdue: overdueInvoices.length > 0,
    overdueCents,
    overdueSince: overdueInvoices[0]?.dueAt ?? null,
    insurance: {
      provider: patient.insuranceProvider,
      plan: patient.insurancePlan,
      annualMaxCents,
      usedCents,
      remainingCents: annualMaxCents == null ? null : Math.max(0, annualMaxCents - usedCents),
      usedPct:
        annualMaxCents == null || annualMaxCents === 0
          ? null
          : Math.min(100, Math.round((usedCents / annualMaxCents) * 100)),
    },
  };
}
