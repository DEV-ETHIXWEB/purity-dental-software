import "server-only";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/auth/permissions";
import { getNotificationPreferences } from "@/lib/data/account";
import { refreshOverdueInvoices } from "@/lib/data/billing";
import { threadsAwaitingReply } from "@/lib/data/messaging";
import { listFollowUps } from "@/lib/data/patients";
import { preferenceIsOn } from "@/lib/notification-preferences";
import { PAID_TWICE_ACTION } from "@/lib/payments";
import { SLOT_FREE_STATUSES } from "@/lib/appointment-status";
import { clinicDayKey, formatClinicDateShort, formatClinicTime } from "@/lib/datetime";
import { invoiceNumber } from "@/lib/billing-format";
import { patientFullName } from "@/lib/patient-format";
import type { SessionUser } from "@/lib/auth/session";
import type { ShellNotification } from "@/components/shell/types";

/**
 * What the bell shows. Worked out from real records rather than stored, so
 * "unread" means "still waiting": a row goes when the message is answered or
 * the invoice is paid. Each kind follows the switch on the Settings page.
 *
 * This runs on every page, so each query asks only for the few rows it shows.
 */

const MAX_ITEMS = 6;
const DAY_MS = 86_400_000;
/** How long a patient's own booking changes and double payments stay on the bell. */
const CHANGES_FOR_MS = 3 * DAY_MS;
const PAID_TWICE_FOR_MS = 30 * DAY_MS;

const PATIENT_CHANGES: Record<string, string> = {
  "appointment.booked_by_patient": "booked a visit",
  "appointment.rescheduled_by_patient": "moved their visit",
  "appointment.cancelled_by_patient": "cancelled their visit",
};

function relativeTime(date: Date, now: Date, timeZone: string): string {
  const minutes = Math.round((now.getTime() - date.getTime()) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return formatClinicDateShort(date, timeZone);
}

function newest(items: ShellNotification[]): ShellNotification[] {
  return items.sort((a, b) => b.sortKey - a.sortKey).slice(0, MAX_ITEMS);
}

/** For staff: messages to answer, patients due back, overdue bills, and what patients changed themselves. */
export async function staffNotifications(
  user: SessionUser,
  basePath: string,
  timeZone: string,
): Promise<ShellNotification[]> {
  const { organizationId } = user;
  const now = new Date();
  const preferences = await getNotificationPreferences(user.id);
  const wants = (id: string) => preferenceIsOn(preferences, id);
  const canSeePatients = hasPermission(user, "patients.view");
  const canSeeBilling = hasPermission(user, "billing.view") && wants("notif-billing");

  const [threads, followUps, overdue, changes, paidTwice] = await Promise.all([
    hasPermission(user, "messaging.reply") && wants("notif-messages")
      ? threadsAwaitingReply(organizationId, MAX_ITEMS)
      : [],
    canSeePatients && wants("notif-followups") ? listFollowUps(organizationId, 3) : [],
    canSeeBilling ? overdueInvoices(organizationId) : [],
    wants("notif-appts") ? patientChanges(user, new Date(now.getTime() - CHANGES_FOR_MS)) : [],
    canSeeBilling
      ? prisma.auditLog.findMany({
          where: {
            organizationId,
            action: PAID_TWICE_ACTION,
            createdAt: { gte: new Date(now.getTime() - PAID_TWICE_FOR_MS) },
          },
          select: { resourceId: true, createdAt: true },
          orderBy: { createdAt: "desc" },
          take: MAX_ITEMS,
        })
      : [],
  ]);

  return newest([
    ...threads.map((thread) => ({
      id: `msg-${thread.id}`,
      kind: "message" as const,
      title: `New message from ${thread.patientName}`,
      meta: relativeTime(thread.at, now, timeZone),
      href: `${basePath}/messages?thread=${thread.id}`,
      sortKey: thread.at.getTime(),
      unread: true,
    })),
    ...followUps.map((patient) => ({
      id: `recall-${patient.id}`,
      kind: "recall" as const,
      title: `${patientFullName(patient)} is due for recall`,
      meta: patient.recallStatus ?? "Recall due",
      href: `${basePath}/patients/${patient.id}`,
      // Nothing happened at a set time, so these sit just behind anything new.
      sortKey: now.getTime() - DAY_MS,
      unread: true,
    })),
    ...overdue.map((invoice) => ({
      id: `inv-${invoice.id}`,
      kind: "billing" as const,
      title: `Invoice ${invoiceNumber(invoice)} is overdue`,
      meta: `${patientFullName(invoice.patient)} · ${relativeTime(invoice.issuedAt, now, timeZone)}`,
      href: `${basePath}/billing/invoices/${invoice.id}`,
      sortKey: invoice.issuedAt.getTime(),
      unread: true,
    })),
    ...changes.map((change) => ({
      id: `change-${change.id}`,
      kind: "appointment" as const,
      title: `${change.patientName} ${change.what}`,
      meta: `${formatClinicDateShort(change.startTime, timeZone)} at ${formatClinicTime(change.startTime, timeZone)}`,
      href: `${basePath}/schedule?day=${clinicDayKey(change.startTime, timeZone)}`,
      sortKey: change.at.getTime(),
      unread: false,
    })),
    ...paidTwice.map((row) => ({
      id: `twice-${row.resourceId}`,
      kind: "billing" as const,
      title: "A bill was paid online after it was settled",
      meta: `Refund it in Stripe · ${relativeTime(row.createdAt, now, timeZone)}`,
      href: `${basePath}/billing/invoices/${row.resourceId}`,
      sortKey: row.createdAt.getTime(),
      unread: true,
    })),
  ]);
}

async function overdueInvoices(organizationId: string) {
  await refreshOverdueInvoices(organizationId);
  return prisma.invoice.findMany({
    where: { organizationId, status: "OVERDUE" },
    select: { id: true, invoiceSeq: true, issuedAt: true, patient: { select: { firstName: true, lastName: true } } },
    orderBy: { issuedAt: "desc" },
    take: 3,
  });
}

/** Bookings patients made, moved or cancelled themselves. Clinicians see only their own. */
async function patientChanges(user: SessionUser, since: Date) {
  const rows = await prisma.auditLog.findMany({
    where: {
      organizationId: user.organizationId,
      action: { in: Object.keys(PATIENT_CHANGES) },
      createdAt: { gte: since },
    },
    select: { id: true, action: true, resourceId: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  if (rows.length === 0) return [];
  const isClinician = user.role === "DENTIST" || user.role === "HYGIENIST";
  const visits = await prisma.appointment.findMany({
    where: {
      organizationId: user.organizationId,
      id: { in: rows.map((r) => r.resourceId) },
      ...(isClinician ? { providerId: user.id } : {}),
    },
    select: { id: true, startTime: true, patient: { select: { firstName: true, lastName: true } } },
  });
  const byId = new Map(visits.map((v) => [v.id, v]));
  const seen = new Set<string>();
  return rows.flatMap((row) => {
    const visit = byId.get(row.resourceId);
    // Only the latest change to each visit still matters.
    if (!visit || seen.has(visit.id)) return [];
    seen.add(visit.id);
    return [
      {
        id: row.id,
        what: PATIENT_CHANGES[row.action],
        patientName: patientFullName(visit.patient),
        startTime: visit.startTime,
        at: row.createdAt,
      },
    ];
  });
}

/** For a patient: their next visit, a reply from the practice, and bills to pay. */
export async function patientNotifications(
  organizationId: string,
  patientId: string,
  timeZone: string,
): Promise<ShellNotification[]> {
  const now = new Date();
  await refreshOverdueInvoices(organizationId);
  const [latest, next, bills] = await Promise.all([
    prisma.message.findFirst({
      where: { conversation: { organizationId, patientId } },
      orderBy: { sentAt: "desc" },
      select: { id: true, sender: true, sentAt: true },
    }),
    prisma.appointment.findFirst({
      where: { organizationId, patientId, startTime: { gte: now }, status: { notIn: SLOT_FREE_STATUSES } },
      orderBy: { startTime: "asc" },
      select: { id: true, procedureType: true, startTime: true },
    }),
    prisma.invoice.findMany({
      where: { organizationId, patientId, status: { in: ["PENDING", "OVERDUE"] } },
      orderBy: { issuedAt: "desc" },
      select: { id: true, invoiceSeq: true, status: true, issuedAt: true },
      take: MAX_ITEMS,
    }),
  ]);

  return newest([
    ...(latest?.sender === "PROVIDER"
      ? [
          {
            id: `msg-${latest.id}`,
            kind: "message" as const,
            title: "New message from your care team",
            meta: relativeTime(latest.sentAt, now, timeZone),
            href: "/patient/messages",
            sortKey: latest.sentAt.getTime(),
            unread: true,
          },
        ]
      : []),
    ...(next
      ? [
          {
            id: `appt-${next.id}`,
            kind: "appointment" as const,
            title: `${next.procedureType} appointment`,
            meta: `${formatClinicDateShort(next.startTime, timeZone)} at ${formatClinicTime(next.startTime, timeZone)}`,
            href: "/patient/appointments",
            sortKey: now.getTime(),
            unread: false,
          },
        ]
      : []),
    ...bills.map((invoice) => ({
      id: `inv-${invoice.id}`,
      kind: "billing" as const,
      title: `Invoice ${invoiceNumber(invoice)} is ${invoice.status === "OVERDUE" ? "overdue" : "due"}`,
      meta: relativeTime(invoice.issuedAt, now, timeZone),
      href: "/patient/billing",
      sortKey: invoice.issuedAt.getTime(),
      unread: invoice.status === "OVERDUE",
    })),
  ]);
}
