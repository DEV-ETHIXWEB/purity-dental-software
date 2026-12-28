import "server-only";
import { prisma } from "@/lib/prisma";
import type { CurrentSession } from "@/lib/auth/session";
import type { Prisma } from "@/generated/prisma/client";
import { reportFailure } from "@/lib/report-failure";

/**
 * Write an AuditLog row for a security- or data-relevant action. Call this
 * from every Server Action that mutates data, after the mutation succeeds
 * (see `src/lib/actions/mark-invoice-paid.ts` / `register-patient.ts` for
 * the pattern). Failure to write an audit row should not fail the parent
 * mutation — logging is best-effort observability, not a transactional
 * guarantee — so callers should not let an audit-log error mask a
 * successful mutation's result.
 */
export interface AuditLogInput {
  organizationId: string;
  /** Left out for something the system did by itself, such as recording an online payment. */
  actorUserId?: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata?: Prisma.InputJsonValue;
}

export async function writeAuditLog(input: AuditLogInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        metadata: input.metadata,
      },
    });
  } catch (error) {
    // What the person did has already been saved, so this must not undo it.
    reportFailure(`Recording "${input.action}"`, error);
  }
}

/** The same person reopening the same record within this long is one look, not several. */
const SAME_VIEW_MS = 10 * 60 * 1000;

/**
 * Records that someone opened a patient's record or a document: who looked
 * matters as much as who changed something. Patients reading their own records
 * are not logged.
 */
export async function recordView(
  session: CurrentSession,
  view: Pick<AuditLogInput, "action" | "resourceType" | "resourceId" | "metadata">,
): Promise<void> {
  if (session.user.role === "PATIENT") return;
  const { organizationId, id: actorUserId } = session.user;
  const recent = await prisma.auditLog
    .findFirst({
      where: {
        organizationId,
        actorUserId,
        action: view.action,
        resourceId: view.resourceId,
        createdAt: { gte: new Date(Date.now() - SAME_VIEW_MS) },
      },
      select: { id: true },
    })
    .catch(() => null);
  if (!recent) await writeAuditLog({ organizationId, actorUserId, ...view });
}
