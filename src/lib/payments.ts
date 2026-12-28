import "server-only";
import Stripe from "stripe";
import { prisma } from "@/lib/prisma";
import { appUrl, getEnv } from "@/lib/env";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { settleInvoice } from "@/lib/data/billing";
import { invoiceNumber } from "@/lib/billing-format";
import { notifyPatientBill } from "@/lib/notify";
import { reportFailure } from "@/lib/report-failure";

/**
 * Online card payment through Stripe's own hosted checkout page.
 *
 * Card details are typed on Stripe's page and never reach this app. Stripe is
 * told an invoice number and an amount: no name, treatment or diagnosis.
 *
 * Needs both keys. Without the webhook secret a payment could go through with
 * nobody told, so the whole feature stays off until it is set as well.
 */
export function onlinePaymentsEnabled(): boolean {
  const { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET } = getEnv();
  return Boolean(STRIPE_SECRET_KEY && STRIPE_WEBHOOK_SECRET);
}

/** Stripe won't take less than this. */
export const MINIMUM_ONLINE_CENTS = 50;

/** Audit action for money that arrived for a bill that was already settled. */
export const PAID_TWICE_ACTION = "invoice.paid_twice";

let client: Stripe | null = null;

function stripe(): Stripe {
  client ??= new Stripe(getEnv().STRIPE_SECRET_KEY ?? "", { maxNetworkRetries: 2, timeout: 15_000 });
  return client;
}

export type CheckoutStart = { url: string } | { alreadyPaid: true };

/**
 * The checkout page for an unpaid invoice.
 *
 * One page per invoice at a time: an open one is handed out again, and the
 * idempotency key makes Stripe return the same page to two tabs that ask at
 * the same moment. Otherwise a patient could pay the same bill twice.
 */
export async function openCheckout(invoice: {
  id: string;
  organizationId: string;
  invoiceSeq: number;
  totalCents: number;
  checkoutSessionId: string | null;
}): Promise<CheckoutStart> {
  if (invoice.checkoutSessionId) {
    const current = await stripe().checkout.sessions.retrieve(invoice.checkoutSessionId);
    if (current.status === "complete") {
      await recordCheckout(current);
      return { alreadyPaid: true };
    }
    if (current.status === "open" && current.url) return { url: current.url };
  }

  const billing = `${appUrl()}/patient/billing`;
  const session = await stripe().checkout.sessions.create(
    {
      mode: "payment",
      // Cards settle at once. Slower methods would leave a bill half paid for days.
      allowed_payment_method_types: ["card"],
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: invoice.totalCents,
            product_data: { name: `Invoice ${invoiceNumber(invoice)}` },
          },
        },
      ],
      metadata: { invoiceId: invoice.id, organizationId: invoice.organizationId },
      success_url: `${billing}?payment={CHECKOUT_SESSION_ID}`,
      cancel_url: billing,
    },
    { idempotencyKey: `invoice-${invoice.id}-${invoice.checkoutSessionId ?? "first"}` },
  );
  if (!session.url) throw new Error("Stripe returned no checkout page.");

  await prisma.invoice.update({
    where: { id: invoice.id },
    data: { checkoutSessionId: session.id },
  });
  return { url: session.url };
}

/**
 * Stops an invoice from being paid online, before staff settle or void it.
 * Resolves to false when the patient got there first and has already paid.
 */
export async function closeCheckout(organizationId: string, invoiceId: string): Promise<boolean> {
  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, organizationId, checkoutSessionId: { not: null } },
    select: { checkoutSessionId: true, status: true },
  });
  if (!invoice?.checkoutSessionId || !onlinePaymentsEnabled()) return true;
  if (invoice.status !== "PENDING" && invoice.status !== "OVERDUE") return true;

  const session = await stripe().checkout.sessions.retrieve(invoice.checkoutSessionId);
  if (session.status === "open") {
    await stripe().checkout.sessions.expire(session.id);
    return true;
  }
  if (session.status === "complete" && session.payment_status === "paid") {
    await recordCheckout(session);
    return false;
  }
  return true;
}

/**
 * Records a finished checkout. Safe to call any number of times for the same
 * payment: Stripe repeats webhooks, and the patient's return does the same job.
 */
export async function recordCheckout(session: Stripe.Checkout.Session): Promise<void> {
  if (session.payment_status !== "paid") return;
  const { invoiceId, organizationId } = session.metadata ?? {};
  const paymentId =
    typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
  if (!invoiceId || !organizationId || !paymentId) return;

  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, organizationId },
    select: { totalCents: true, onlinePaymentId: true },
  });
  if (!invoice) throw new Error(`Payment ${paymentId} is for an invoice that doesn't exist.`);
  if (invoice.onlinePaymentId === paymentId) return;
  if (session.amount_total !== invoice.totalCents || session.currency !== "usd") {
    throw new Error(`Payment ${paymentId} doesn't match the invoice amount.`);
  }

  const outcome = await settleInvoice({
    organizationId,
    invoiceId,
    method: "ONLINE",
    onlinePaymentId: paymentId,
  });
  if (outcome === "already-settled") {
    // The webhook and the patient's return can land together; only one records it.
    const now = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      select: { onlinePaymentId: true },
    });
    if (now?.onlinePaymentId === paymentId) return;
    const known = await prisma.auditLog.findFirst({
      where: { organizationId, action: PAID_TWICE_ACTION, resourceId: invoiceId },
      select: { id: true },
    });
    if (known) return;
  }

  await writeAuditLog({
    organizationId,
    action: outcome === "settled" ? "invoice.paid_online" : PAID_TWICE_ACTION,
    resourceType: "Invoice",
    resourceId: invoiceId,
    metadata: { paymentId, amountCents: session.amount_total },
  });
  if (outcome === "settled") await notifyPatientBill(invoiceId, "paid");
}

/**
 * Settles the bill as the patient comes back from checkout, in case they
 * arrive before the webhook does. The page must belong to one of their own
 * invoices, so an id from somewhere else does nothing.
 */
export async function confirmReturn(patientId: string, checkoutSessionId: string): Promise<boolean> {
  if (!onlinePaymentsEnabled()) return false;
  const invoice = await prisma.invoice.findFirst({
    where: { patientId, checkoutSessionId },
    select: { status: true },
  });
  if (!invoice) return false;
  if (invoice.status === "PAID") return true;
  try {
    const session = await stripe().checkout.sessions.retrieve(checkoutSessionId);
    await recordCheckout(session);
    return session.payment_status === "paid";
  } catch (error) {
    reportFailure("Checkout return", error);
    return false;
  }
}

/** Checks that a webhook really came from Stripe, and reads it. Throws if it didn't. */
export function readWebhook(body: string, signature: string): Stripe.Event {
  return stripe().webhooks.constructEvent(body, signature, getEnv().STRIPE_WEBHOOK_SECRET ?? "");
}
