import { MessagesView } from "@/components/messages/MessagesView";
import { requirePagePermission } from "@/lib/auth/require-portal";
import { listConversations } from "@/lib/data/messaging";
import type { UserRole } from "@/generated/prisma/client";

/** The Messages page. Every staff portal shows the same inbox, so whoever is in can answer. */
export async function StaffInbox({
  role,
  thread,
}: {
  role: UserRole;
  /** `?thread=` from the address. */
  thread: string | string[] | undefined;
}) {
  const session = await requirePagePermission("messaging.reply", [role, "ADMIN"]);
  const conversations = await listConversations(session.user.organizationId);
  const waiting = conversations.filter((c) => c.unreadCount > 0).length;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-text-primary">Messages</h1>
        <p className="text-sm text-text-secondary">
          {waiting === 0
            ? "Nobody is waiting for a reply."
            : `${waiting} ${waiting === 1 ? "patient is" : "patients are"} waiting for a reply.`}
        </p>
      </div>

      <MessagesView
        // Following another alert while already here opens that thread.
        key={typeof thread === "string" ? thread : "inbox"}
        conversations={conversations}
        initialThreadId={typeof thread === "string" ? thread : undefined}
      />
    </div>
  );
}
