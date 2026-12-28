"use server";

import { requirePermission } from "@/lib/auth/authorize";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { CLINICAL_NOTE_MAX } from "@/lib/clinical-notes";
import { getOrganization } from "@/lib/data/organization";
import { DEFAULT_CLINIC_TIMEZONE, clinicDayKey } from "@/lib/datetime";
import { prisma } from "@/lib/prisma";
import { revalidatePatient } from "@/lib/revalidate";
import type { ChartResult } from "@/lib/actions/treatment-plan";
import { reportFailure } from "@/lib/report-failure";

const isBetween = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

/**
 * Records a perio reading. Readings are kept, so change over time can be seen,
 * but a second one on the same day corrects the first.
 */
export async function savePerioReading(params: {
  patientId: string;
  avgPocketDepthMm: number;
  bleedingPercent: number;
}): Promise<ChartResult> {
  try {
    const { user } = await requirePermission("treatment.log");
    const { organizationId } = user;
    if (!isBetween(params.avgPocketDepthMm, 0.5, 15)) {
      return { ok: false, error: "Enter an average depth from 0.5 to 15 mm." };
    }
    if (!isBetween(params.bleedingPercent, 0, 100)) {
      return { ok: false, error: "Enter bleeding as a percentage from 0 to 100." };
    }
    const [patient, practice] = await Promise.all([
      prisma.patient.findFirst({
        where: { id: params.patientId, organizationId },
        select: { id: true, perioChartEntries: { orderBy: { chartedAt: "desc" }, take: 1 } },
      }),
      getOrganization(organizationId),
    ]);
    if (!patient) return { ok: false, error: "Patient not found." };

    const timeZone = practice?.timezone ?? DEFAULT_CLINIC_TIMEZONE;
    const now = new Date();
    const last = patient.perioChartEntries.at(0);
    const data = {
      avgPocketDepthMm: Math.round(params.avgPocketDepthMm * 10) / 10,
      bleedingPercent: Math.round(params.bleedingPercent),
      chartedAt: now,
    };
    const corrects = last && clinicDayKey(last.chartedAt, timeZone) === clinicDayKey(now, timeZone) ? last : null;
    const { id } = corrects
      ? await prisma.perioChartEntry.update({ where: { id: corrects.id }, data, select: { id: true } })
      : await prisma.perioChartEntry.create({
          data: { ...data, organizationId, patientId: patient.id },
          select: { id: true },
        });

    await writeAuditLog({
      organizationId,
      actorUserId: user.id,
      action: "treatment.perio_charted",
      resourceType: "PerioChartEntry",
      resourceId: id,
      metadata: {
        patientId: patient.id,
        avgPocketDepthMm: data.avgPocketDepthMm,
        bleedingPercent: data.bleedingPercent,
        ...(corrects
          ? { replaced: { avgPocketDepthMm: corrects.avgPocketDepthMm, bleedingPercent: corrects.bleedingPercent } }
          : {}),
      },
    });
    revalidatePatient(patient.id);
    return { ok: true };
  } catch (error) {
    reportFailure("savePerioReading", error);
    return { ok: false, error: "Couldn't save this reading. Please try again." };
  }
}

/** Adds to the patient's clinical notes. Notes are never edited, so the record stays as it was written. */
export async function addClinicalNote(patientId: string, text: string): Promise<ChartResult> {
  try {
    const { user } = await requirePermission("treatment.log");
    const { organizationId } = user;
    const body = text.trim();
    if (!body) return { ok: false, error: "Write a note first." };
    if (body.length > CLINICAL_NOTE_MAX) {
      return { ok: false, error: `Keep the note under ${CLINICAL_NOTE_MAX} characters.` };
    }
    const patient = await prisma.patient.findFirst({
      where: { id: patientId, organizationId },
      select: { id: true },
    });
    if (!patient) return { ok: false, error: "Patient not found." };
    const note = await prisma.clinicalNote.create({
      data: { organizationId, patientId, authorId: user.id, body },
      select: { id: true },
    });
    await writeAuditLog({
      organizationId,
      actorUserId: user.id,
      action: "treatment.note_added",
      resourceType: "ClinicalNote",
      resourceId: note.id,
      metadata: { patientId },
    });
    revalidatePatient(patientId);
    return { ok: true };
  } catch (error) {
    reportFailure("addClinicalNote", error);
    return { ok: false, error: "Couldn't save this note. Please try again." };
  }
}
