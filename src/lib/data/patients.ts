import "server-only";
import {
  RECALL_REMINDER_ACTION,
  RECALL_REMINDER_COOLDOWN_MS,
} from "@/lib/recall-reminder";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import type { Patient, PatientStatus, UserRole } from "@/generated/prisma/client";
import { PATIENT_SUMMARY_SELECT, type PatientSummary } from "@/lib/patient-format";
import { SLOT_FREE_STATUSES } from "@/lib/appointment-status";
import { RECALL_NOTICE_DAYS, recallStatusFor } from "@/lib/recall";

/**
 * Patient queries. Every read is scoped by `organizationId`; callers resolve
 * that from `requireSession()`/`requireRole()` first and never accept it from
 * a client.
 *
 * Pure formatting helpers (patientFullName, patientAge) live in
 * `@/lib/patient-format`, because this module is `"server-only"`.
 */

/**
 * Fills in the last visit, next visit and recall status from appointments.
 *
 * The columns of the same names are never updated when a visit is booked,
 * moved, cancelled or completed, so they go stale. Working them out on read
 * can't. The stored last visit is only used for someone with no completed
 * visit here yet, such as a patient brought over from another system.
 */
export async function withDerivedVisitDates<
  T extends Pick<Patient, "id" | "status" | "recallMonths" | "lastCleaningAt">,
>(
  organizationId: string,
  patients: T[],
): Promise<(T & Pick<Patient, "nextApptAt" | "recallStatus">)[]> {
  if (patients.length === 0) return [];
  const patientId = { in: patients.map((p) => p.id) };
  const now = new Date();

  const [upcoming, lastVisits] = await Promise.all([
    prisma.appointment.groupBy({
      by: ["patientId"],
      where: {
        organizationId,
        patientId,
        startTime: { gte: now },
        status: { notIn: SLOT_FREE_STATUSES },
      },
      _min: { startTime: true },
    }),
    prisma.appointment.groupBy({
      by: ["patientId"],
      where: { organizationId, patientId, status: "COMPLETED" },
      _max: { startTime: true },
    }),
  ]);
  const nextByPatient = new Map(upcoming.map((row) => [row.patientId, row._min.startTime]));
  const lastByPatient = new Map(lastVisits.map((row) => [row.patientId, row._max.startTime]));

  return patients.map((p) => {
    const nextApptAt = nextByPatient.get(p.id) ?? null;
    const lastCleaningAt = lastByPatient.get(p.id) ?? p.lastCleaningAt;
    const recallStatus = recallStatusFor(
      { status: p.status, recallMonths: p.recallMonths, lastVisitAt: lastCleaningAt, nextVisitAt: nextApptAt },
      now,
    );
    return { ...p, nextApptAt, lastCleaningAt, recallStatus };
  });
}

/** Rows on one page of the patients list. */
export const PATIENTS_PAGE_SIZE = 25;

export type PatientStatusFilter = PatientStatus | "ALL";
const STATUS_FILTERS: PatientStatusFilter[] = ["ACTIVE", "COMPLETED", "INACTIVE", "ALL"];

/** A row on the patients list. */
export type PatientRow = PatientSummary &
  Pick<Patient, "sex" | "status" | "lastCleaningAt" | "nextApptAt" | "recallStatus">;

export interface PatientPage {
  patients: PatientRow[];
  query: string;
  status: PatientStatusFilter;
  /** How many match the search in each status, for the filter tabs. */
  counts: Record<PatientStatusFilter, number>;
  /** How many patients the practice has in total. */
  total: number;
  page: number;
  pageCount: number;
}

/** Matches every word typed against name, email or phone, so "ava ngu" finds Ava Nguyen. */
export function patientSearch(query: string): Prisma.PatientWhereInput {
  const words = query.trim().split(/\s+/).filter(Boolean).slice(0, 6);
  return {
    AND: words.map((word) => {
      const like = { contains: word, mode: "insensitive" } as const;
      return { OR: [{ firstName: like }, { lastName: like }, { email: like }, { phone: like }] };
    }),
  };
}

/** One page of the patients list. */
export async function findPatients(
  organizationId: string,
  /** Straight from the address: `?q=`, `?status=` and `?page=`. */
  params: Record<string, string | string[] | undefined>,
): Promise<PatientPage> {
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  // A search looks through everyone, so an archived patient still turns up.
  const status = STATUS_FILTERS.find((s) => s === params.status) ?? (query ? "ALL" : "ACTIVE");
  const matching = { organizationId, ...patientSearch(query) };

  const [groups, total] = await Promise.all([
    prisma.patient.groupBy({ by: ["status"], where: matching, _count: true }),
    prisma.patient.count({ where: { organizationId } }),
  ]);
  const counts: PatientPage["counts"] = { ACTIVE: 0, COMPLETED: 0, INACTIVE: 0, ALL: 0 };
  for (const group of groups) {
    counts[group.status] = group._count;
    counts.ALL += group._count;
  }

  const pageCount = Math.max(1, Math.ceil(counts[status] / PATIENTS_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(Number(params.page)) || 1), pageCount);
  const patients = await prisma.patient.findMany({
    where: { ...matching, ...(status === "ALL" ? {} : { status }) },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
    skip: (page - 1) * PATIENTS_PAGE_SIZE,
    take: PATIENTS_PAGE_SIZE,
    select: {
      ...PATIENT_SUMMARY_SELECT,
      sex: true,
      status: true,
      recallMonths: true,
      lastCleaningAt: true,
    },
  });
  return {
    query,
    status,
    patients: await withDerivedVisitDates(organizationId, patients),
    counts,
    total,
    page,
    pageCount,
  };
}

/** Enough to tell two patients with the same name apart in a picker. */
export interface PatientOption {
  id: string;
  name: string;
  dateOfBirth: Date;
  phone: string | null;
}

/** The first few patients matching a search, for choosing one in a form. Archived patients are left out. */
export async function findPatientOptions(organizationId: string, query: string): Promise<PatientOption[]> {
  const patients = await prisma.patient.findMany({
    where: { organizationId, ...patientSearch(query), status: { not: "INACTIVE" } },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    take: 8,
    select: { id: true, firstName: true, lastName: true, dateOfBirth: true, phone: true },
  });
  return patients.map(({ firstName, lastName, ...rest }) => ({
    ...rest,
    name: `${firstName} ${lastName}`,
  }));
}

/** Scoped by organizationId so one tenant can never fetch another tenant's patient by guessing an id. */
export async function getPatientById(organizationId: string, id: string): Promise<Patient | null> {
  const patient = await prisma.patient.findFirst({ where: { id, organizationId } });
  if (!patient) return null;
  const [withNext] = await withDerivedVisitDates(organizationId, [patient]);
  return withNext;
}

/** A patient's portal account, for the front desk. */
export interface PatientLogin {
  email: string;
  isActive: boolean;
  /** Null until they've used their invitation. */
  passwordSetAt: Date | null;
}

export async function getPatientLogin(userId: string | null): Promise<PatientLogin | null> {
  if (!userId) return null;
  return prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, isActive: true, passwordSetAt: true },
  });
}

/** Resolves a signed-in PATIENT-role user's own clinical Patient record — the Patient portal's identity source. */
export async function getPatientForUser(userId: string): Promise<Patient | null> {
  const patient = await prisma.patient.findUnique({ where: { userId } });
  if (!patient) return null;
  const [derived] = await withDerivedVisitDates(patient.organizationId, [patient]);
  return derived;
}

/** Someone due back, with why in `recallStatus`. */
export type FollowUp = PatientSummary & Pick<Patient, "recallStatus">;

/**
 * Active patients due back within a month or already late, with nothing
 * booked. The most overdue come first.
 */
export async function listFollowUps(organizationId: string, limit = 5): Promise<FollowUp[]> {
  const now = new Date();
  const noticeUntil = new Date(now.getTime() + RECALL_NOTICE_DAYS * 86_400_000);
  const due = await prisma.$queryRaw<{ id: string }[]>`
    SELECT p."id"
    FROM "patients" p
    LEFT JOIN LATERAL (
      SELECT max(a."startTime") AS "at" FROM "appointments" a
      WHERE a."patientId" = p."id" AND a."status" = 'COMPLETED'
    ) visit ON true
    WHERE p."organizationId" = ${organizationId}
      AND p."status" = 'ACTIVE'
      AND COALESCE(visit."at", p."lastCleaningAt") + make_interval(months => p."recallMonths") <= ${noticeUntil}
      AND NOT EXISTS (
        SELECT 1 FROM "appointments" a
        WHERE a."patientId" = p."id" AND a."startTime" >= ${now}
          AND a."status" NOT IN ('CANCELLED', 'NO_SHOW')
      )
    ORDER BY COALESCE(visit."at", p."lastCleaningAt") + make_interval(months => p."recallMonths")
    LIMIT ${limit}
  `;
  if (due.length === 0) return [];
  const patients = await prisma.patient.findMany({
    where: { id: { in: due.map((p) => p.id) } },
    select: {
      ...PATIENT_SUMMARY_SELECT,
      status: true,
      recallMonths: true,
      lastCleaningAt: true,
    },
  });
  const order = new Map(due.map((p, i) => [p.id, i]));
  patients.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  return withDerivedVisitDates(organizationId, patients);
}

/**
 * Which of these patients have had a recall reminder inside the cooldown.
 *
 * Read from the audit trail rather than the message thread: the audit row is
 * what `sendRecallReminder` de-duplicates against, so reading the same
 * source keeps the button's initial state and the server's answer in
 * agreement. Matching on message text would drift the moment the wording
 * changes.
 */
export async function recentlyRemindedPatientIds(
  organizationId: string,
  patientIds: string[],
): Promise<Set<string>> {
  if (patientIds.length === 0) return new Set();
  const rows = await prisma.auditLog.findMany({
    where: {
      organizationId,
      action: RECALL_REMINDER_ACTION,
      resourceId: { in: patientIds },
      createdAt: { gte: new Date(Date.now() - RECALL_REMINDER_COOLDOWN_MS) },
    },
    select: { resourceId: true },
  });
  return new Set(rows.map((r) => r.resourceId));
}

/** The clinician a patient is currently under, and how that was decided. */
export interface AssignedProvider {
  id: string;
  name: string;
  role: UserRole;
}

/**
 * Who each patient is currently seeing, keyed by patient id.
 *
 * There is no `Patient.providerId` column — a patient isn't formally assigned
 * to a clinician anywhere in the schema — so this derives it the same way the
 * Patient portal's "your care team" does: whoever treated them most recently.
 * Deriving it means it can't go stale the way a denormalised column would
 * (see `withDerivedVisitDates` above for what that looked like).
 *
 * `distinct` on `patientId` with a descending sort gives Prisma the latest
 * appointment per patient in one query rather than one per patient.
 */
export async function assignedProviders(
  organizationId: string,
  patientIds: string[],
): Promise<Map<string, AssignedProvider>> {
  if (patientIds.length === 0) return new Map();

  const latest = await prisma.appointment.findMany({
    where: { organizationId, patientId: { in: patientIds }, status: { not: "CANCELLED" } },
    distinct: ["patientId"],
    orderBy: [{ patientId: "asc" }, { startTime: "desc" }],
    select: {
      patientId: true,
      provider: { select: { id: true, name: true, role: true } },
    },
  });

  return new Map(
    latest.map((row) => [
      row.patientId,
      { id: row.provider.id, name: row.provider.name, role: row.provider.role },
    ]),
  );
}
