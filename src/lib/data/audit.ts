import "server-only";
import { invoiceNumber } from "@/lib/billing-format";
import { auditActionsNamed } from "@/lib/audit-format";
import { patientSearch } from "@/lib/data/patients";
import { patientFullName } from "@/lib/patient-format";
import { addDays, instantOnDay, isDayKey } from "@/lib/practice-hours";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

/** What the Activity page reads: who did what, to whose record, and when. */

export interface AuditEntry {
  id: string;
  action: string;
  createdAt: Date;
  /** Null for something the system did by itself, or a person since deleted. */
  actorName: string | null;
  /** What it was about, such as a patient or an invoice number. */
  subject: { label: string; href?: string } | null;
  /** What was recorded with it, as written. */
  details: string | null;
}

export interface AuditPage {
  entries: AuditEntry[];
  /** How many match. */
  total: number;
  page: number;
  pageCount: number;
  /** The filters in use, cleaned up for the form. */
  filters: { q: string; actor: string; from: string; to: string };
}

const PAGE_SIZE = 50;
/** A search for a common surname still has to end somewhere. */
const MAX_PATIENTS = 20;

/** Every record that belongs to these patients, so a search by name finds their invoices and visits too. */
async function recordsOf(organizationId: string, patientIds: string[]): Promise<string[]> {
  const where = { organizationId, patientId: { in: patientIds } };
  const select = { id: true } as const;
  const rows = await Promise.all([
    prisma.appointment.findMany({ where, select }),
    prisma.invoice.findMany({ where, select }),
    prisma.document.findMany({ where, select }),
    prisma.prescription.findMany({ where, select }),
    prisma.consentForm.findMany({ where, select }),
    prisma.treatmentPlanItem.findMany({ where, select }),
    prisma.perioChartEntry.findMany({ where, select }),
    prisma.clinicalNote.findMany({ where, select }),
  ]);
  return rows.flat().map((row) => row.id);
}

async function matching(organizationId: string, search: string): Promise<Prisma.AuditLogWhereInput> {
  if (!search) return {};
  const [patients, people] = await Promise.all([
    prisma.patient.findMany({
      where: { organizationId, ...patientSearch(search) },
      select: { id: true, userId: true },
      take: MAX_PATIENTS,
    }),
    prisma.user.findMany({
      where: {
        organizationId,
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { email: { contains: search, mode: "insensitive" } },
        ],
      },
      select: { id: true },
    }),
  ]);
  const patientIds = patients.map((patient) => patient.id);
  const records = patientIds.length > 0 ? await recordsOf(organizationId, patientIds) : [];
  const logins = patients.flatMap((patient) => patient.userId ?? []);
  return {
    OR: [
      { action: { in: auditActionsNamed(search) } },
      { actorUserId: { in: people.map((user) => user.id) } },
      { resourceId: { in: [...patientIds, ...records, ...logins, ...people.map((user) => user.id)] } },
      // Things that have since been deleted, such as a treatment plan step.
      ...patientIds.map((id) => ({ metadata: { path: ["patientId"], equals: id } })),
    ],
  };
}

type Row = Pick<Prisma.AuditLogGetPayload<object>, "resourceType" | "resourceId" | "metadata">;

function patientIdIn(metadata: Prisma.JsonValue | null): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  return typeof metadata.patientId === "string" ? metadata.patientId : null;
}

/** Names what a page of rows was about, in one lookup per kind of record. */
async function nameSubjects(organizationId: string, rows: Row[]) {
  const idsOf = (type: string) => rows.filter((row) => row.resourceType === type).map((row) => row.resourceId);
  const patient = { select: { id: true, firstName: true, lastName: true } } as const;
  const [invoices, visits, users] = await Promise.all([
    prisma.invoice.findMany({
      where: { organizationId, id: { in: idsOf("Invoice") } },
      select: { id: true, invoiceSeq: true, patient },
    }),
    prisma.appointment.findMany({
      where: { organizationId, id: { in: idsOf("Appointment") } },
      select: { id: true, patient },
    }),
    prisma.user.findMany({
      where: { organizationId, id: { in: idsOf("User") } },
      select: { id: true, name: true },
    }),
  ]);
  const patients = await prisma.patient.findMany({
    where: {
      organizationId,
      id: { in: [...idsOf("Patient"), ...rows.flatMap((row) => patientIdIn(row.metadata) ?? [])] },
    },
    ...patient,
  });
  const invoiceById = new Map(invoices.map((invoice) => [invoice.id, invoice]));
  const visitById = new Map(visits.map((visit) => [visit.id, visit]));
  const userById = new Map(users.map((user) => [user.id, user]));
  const patientById = new Map(patients.map((p) => [p.id, p]));

  return (row: Row): AuditEntry["subject"] => {
    const invoice = invoiceById.get(row.resourceId);
    if (invoice) {
      return {
        label: `${invoiceNumber(invoice)}, ${patientFullName(invoice.patient)}`,
        href: `/billing/invoices/${invoice.id}`,
      };
    }
    const who =
      visitById.get(row.resourceId)?.patient ??
      patientById.get(row.resourceType === "Patient" ? row.resourceId : (patientIdIn(row.metadata) ?? ""));
    if (who) return { label: patientFullName(who), href: `/patients/${who.id}` };
    const user = userById.get(row.resourceId);
    return user ? { label: user.name } : null;
  };
}

const ENTRY_SELECT = {
  id: true,
  action: true,
  resourceType: true,
  resourceId: true,
  metadata: true,
  createdAt: true,
  actor: { select: { name: true } },
} as const;

async function toEntries(
  organizationId: string,
  rows: Prisma.AuditLogGetPayload<{ select: typeof ENTRY_SELECT }>[],
): Promise<AuditEntry[]> {
  const subjectOf = await nameSubjects(organizationId, rows);
  return rows.map((row) => ({
    id: row.id,
    action: row.action,
    createdAt: row.createdAt,
    actorName: row.actor?.name ?? null,
    subject: subjectOf(row),
    details: row.metadata === null ? null : JSON.stringify(row.metadata, null, 2),
  }));
}

/** The latest few, for the admin's overview. */
export async function recentAuditEntries(organizationId: string, take: number): Promise<AuditEntry[]> {
  const rows = await prisma.auditLog.findMany({
    where: { organizationId },
    orderBy: { createdAt: "desc" },
    take,
    select: ENTRY_SELECT,
  });
  return toEntries(organizationId, rows);
}

/** One page of the log, newest first. Reads its filters from the address: `?q=`, `?actor=`, `?from=`, `?to=` and `?page=`. */
export async function findAuditEntries(
  organizationId: string,
  timeZone: string,
  params: Record<string, string | string[] | undefined>,
): Promise<AuditPage> {
  const text = (key: string) => (typeof params[key] === "string" ? params[key].trim().slice(0, 100) : "");
  const day = (key: string) => (isDayKey(text(key)) ? text(key) : "");
  const filters = { q: text("q"), actor: text("actor"), from: day("from"), to: day("to") };

  const where: Prisma.AuditLogWhereInput = {
    organizationId,
    ...(filters.actor ? { actorUserId: filters.actor } : {}),
    createdAt: {
      ...(filters.from ? { gte: instantOnDay(filters.from, 0, timeZone) } : {}),
      ...(filters.to ? { lt: instantOnDay(addDays(filters.to, 1), 0, timeZone) } : {}),
    },
    ...(await matching(organizationId, filters.q)),
  };
  const total = await prisma.auditLog.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(Number(params.page)) || 1), pageCount);
  const rows = await prisma.auditLog.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    select: ENTRY_SELECT,
  });
  return {
    entries: await toEntries(organizationId, rows),
    total,
    page,
    pageCount,
    filters,
  };
}

/** Everyone who works here, and anyone who used to, for the "who" filter. */
export async function auditActors(organizationId: string): Promise<{ id: string; name: string }[]> {
  return prisma.user.findMany({
    where: { organizationId, role: { not: "PATIENT" } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}
