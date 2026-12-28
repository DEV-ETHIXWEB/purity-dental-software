"use server";

import { requirePermission } from "@/lib/auth/authorize";
import { markThreadDone } from "@/lib/data/messaging";
import { reportFailure } from "@/lib/report-failure";

/** For a "thanks!" that needs no answer: takes the thread off everyone's waiting list. */
export async function markConversationDone(conversationId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const { user } = await requirePermission("messaging.reply");
    if (await markThreadDone(user.organizationId, String(conversationId))) return { ok: true };
    return { ok: false, error: "That conversation no longer exists." };
  } catch (error) {
    reportFailure("markConversationDone", error);
    return { ok: false, error: "Couldn't save that. Please try again." };
  }
}
