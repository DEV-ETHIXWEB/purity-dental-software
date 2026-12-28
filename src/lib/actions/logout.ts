"use server";

import { redirect } from "next/navigation";
import { destroySession } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/auth/audit-log";

/** Logout Server Action: clears the session cookie, invalidates the session record, and redirects to /login. */
export async function logout(): Promise<void> {
  const user = await destroySession();
  if (user) {
    await writeAuditLog({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: "auth.logout",
      resourceType: "User",
      resourceId: user.id,
    });
  }
  redirect("/login");
}
