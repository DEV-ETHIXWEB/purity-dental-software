"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/authorize";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { prisma } from "@/lib/prisma";
import { isPhone } from "@/lib/validation/contact";
import { reportFailure } from "@/lib/report-failure";

export interface UpdateProfileResult {
  ok: boolean;
  error?: string;
}

const NAME_MAX = 120;

/**
 * Saves the signed-in person's own profile: always the account behind the
 * session, never an id from the browser.
 *
 * Staff can change their name and phone. A patient's name belongs to their
 * medical record, so only the practice changes that; their phone is saved on
 * the record, where staff look for it.
 */
export async function updateMyProfile(data: { name: string; phone: string }): Promise<UpdateProfileResult> {
  try {
    const { user } = await requireSession();
    const name = data.name.trim();
    const phone = data.phone.trim();
    if (phone && !isPhone(phone)) return { ok: false, error: "Enter a valid phone number." };

    if (user.role === "PATIENT") {
      if (!phone) return { ok: false, error: "Enter a phone number so the practice can reach you." };
      await prisma.patient.updateMany({ where: { userId: user.id }, data: { phone } });
    } else {
      if (!name || name.length > NAME_MAX) {
        return { ok: false, error: `Enter a name of up to ${NAME_MAX} characters.` };
      }
      await prisma.user.update({ where: { id: user.id }, data: { name, phone: phone || null } });
    }

    await writeAuditLog({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: "account.profile_updated",
      resourceType: "User",
      resourceId: user.id,
    });
    // The name shows in the frame around every page.
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (error) {
    reportFailure("updateMyProfile", error);
    return { ok: false, error: "Couldn't save your changes. Please try again." };
  }
}
