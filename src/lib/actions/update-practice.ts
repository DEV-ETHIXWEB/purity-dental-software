"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/authorize";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { clinicDayKey } from "@/lib/datetime";
import { isDayKey } from "@/lib/practice-hours";
import { IDLE_MINUTE_CHOICES, MAX_CLOSED_DATES, MAX_TAX_RATE_BPS } from "@/lib/practice-settings";
import { prisma } from "@/lib/prisma";
import { isEmail, isPhone } from "@/lib/validation/contact";
import { reportFailure } from "@/lib/report-failure";

export interface PracticeSettings {
  name: string;
  timezone: string;
  phone: string;
  email: string;
  addressLine: string;
  openMinutes: number;
  closeMinutes: number;
  workDays: number[];
  closedDates: string[];
  taxRateBps: number;
  staffIdleMinutes: number;
}

export interface UpdatePracticeResult {
  ok: boolean;
  error?: string;
}

/** Whether this server knows the zone. A bad one would break every date in the app. */
function isValidTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch (error) {
    reportFailure("isValidTimeZone", error);
    return false;
  }
}

function problemWith(settings: PracticeSettings): string | null {
  if (!settings.name || settings.name.length > 120) return "Enter a practice name of up to 120 characters.";
  if (settings.phone && !isPhone(settings.phone)) return "Enter a valid phone number.";
  if (settings.email && !isEmail(settings.email)) return "Enter a valid email address.";
  if (settings.addressLine.length > 300) return "Keep the address under 300 characters.";
  if (!isValidTimeZone(settings.timezone)) return "That isn't a recognised time zone.";
  const { openMinutes, closeMinutes } = settings;
  if (![openMinutes, closeMinutes].every((m) => Number.isInteger(m) && m >= 0 && m < 24 * 60)) {
    return "Enter the opening and closing times.";
  }
  if (closeMinutes - openMinutes < 60) return "Closing time must be at least 1 hour after opening.";
  if (settings.workDays.length === 0) return "Choose at least 1 day the practice is open.";
  if (settings.workDays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
    return "Choose the days the practice is open.";
  }
  if (!settings.closedDates.every(isDayKey)) return "One of the closed days isn't a real date.";
  if (settings.closedDates.length > MAX_CLOSED_DATES) return `Keep it to ${MAX_CLOSED_DATES} closed days.`;
  const { taxRateBps, staffIdleMinutes } = settings;
  if (!Number.isInteger(taxRateBps) || taxRateBps < 0 || taxRateBps > MAX_TAX_RATE_BPS) {
    return `Enter a tax rate between 0% and ${MAX_TAX_RATE_BPS / 100}%.`;
  }
  if (!IDLE_MINUTE_CHOICES.some((choice) => choice === staffIdleMinutes)) return "Choose a sign-out time.";
  return null;
}

/** Saves the settings that apply to everyone at the practice. */
export async function updatePractice(params: PracticeSettings): Promise<UpdatePracticeResult> {
  try {
    const { user } = await requirePermission("practice.manage");
    const { organizationId } = user;

    const settings: PracticeSettings = {
      name: params.name.trim(),
      timezone: params.timezone.trim(),
      phone: params.phone.trim(),
      email: params.email.trim(),
      addressLine: params.addressLine.trim(),
      openMinutes: params.openMinutes,
      closeMinutes: params.closeMinutes,
      workDays: [...new Set(params.workDays)].sort(),
      closedDates: [...new Set(params.closedDates)].sort(),
      taxRateBps: params.taxRateBps,
      staffIdleMinutes: params.staffIdleMinutes,
    };
    const problem = problemWith(settings);
    if (problem) return { ok: false, error: problem };
    // Days that have passed no longer matter.
    const today = clinicDayKey(new Date(), settings.timezone);
    settings.closedDates = settings.closedDates.filter((day) => day >= today);

    const data = {
      ...settings,
      phone: settings.phone || null,
      email: settings.email || null,
      addressLine: settings.addressLine || null,
    };
    const before = await prisma.organization.findUnique({ where: { id: organizationId } });
    if (!before) return { ok: false, error: "Practice not found." };
    const changed = (Object.keys(data) as (keyof typeof data)[]).filter(
      (key) => JSON.stringify(before[key]) !== JSON.stringify(data[key]),
    );
    if (changed.length === 0) return { ok: true };

    await prisma.$transaction([
      prisma.organization.update({ where: { id: organizationId }, data }),
      // Applies to staff who are signed in now, not just from their next sign-in.
      prisma.session.updateMany({
        where: { user: { organizationId, role: { not: "PATIENT" } } },
        data: { idleMinutes: settings.staffIdleMinutes },
      }),
    ]);
    await writeAuditLog({
      organizationId,
      actorUserId: user.id,
      action: "practice.updated",
      resourceType: "Organization",
      resourceId: organizationId,
      metadata: {
        from: Object.fromEntries(changed.map((key) => [key, before[key]])),
        to: Object.fromEntries(changed.map((key) => [key, data[key]])),
      },
    });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (error) {
    reportFailure("updatePractice", error);
    return { ok: false, error: "Couldn't save practice settings. Please try again." };
  }
}
