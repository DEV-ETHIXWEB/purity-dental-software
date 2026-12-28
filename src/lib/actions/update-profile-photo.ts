"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth/authorize";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { MAX_UPLOAD_BYTES, tooBigMessage } from "@/lib/upload-limits";
import { contentsMatch, DAMAGED_FILE } from "@/lib/file-contents";
import { reportFailure } from "@/lib/report-failure";

export interface UpdateProfilePhotoResult {
  ok: boolean;
  error?: string;
}

const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

/**
 * Replaces the signed-in account's profile photo.
 *
 * The bytes live in the row, and `avatarUrl` points at `/api/profile-photo/<id>`.
 * A patient's record has its own copy of that address, which is what staff see,
 * so both are updated together.
 */
export async function updateProfilePhoto(formData: FormData): Promise<UpdateProfilePhotoResult> {
  try {
    const session = await requireSession();

    const file = formData.get("photo");
    if (!(file instanceof File) || file.size === 0) {
      return { ok: false, error: "Choose an image to upload." };
    }
    if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: tooBigMessage(file.size) };
    if (!ALLOWED_TYPES.has(file.type)) {
      return { ok: false, error: "Use a PNG, JPEG or WebP image." };
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    if (!contentsMatch(bytes, file.type)) return { ok: false, error: DAMAGED_FILE };

    // Cache-busted so the browser doesn't keep showing the previous photo at
    // the same URL — the path is stable, only this query string changes.
    const url = `/api/profile-photo/${session.user.id}?v=${Date.now()}`;

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: session.user.id },
        data: { photoData: bytes, photoMimeType: file.type, avatarUrl: url },
      });
      await tx.patient.updateMany({
        where: { userId: session.user.id, organizationId: session.user.organizationId },
        data: { photoUrl: url },
      });
    });

    await writeAuditLog({
      organizationId: session.user.organizationId,
      actorUserId: session.user.id,
      action: "user.photo_updated",
      resourceType: "User",
      resourceId: session.user.id,
    });

    revalidatePath("/", "layout");

    return { ok: true };
  } catch (error) {
    reportFailure("updateProfilePhoto", error);
    return { ok: false, error: "Couldn't upload that photo. Please try again." };
  }
}
