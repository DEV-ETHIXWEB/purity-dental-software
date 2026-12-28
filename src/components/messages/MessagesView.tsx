"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChatIconFilled } from "@/components/ui/icons/purity-icons";
import { Card } from "@/components/ui/Card";
import { ConversationList } from "@/components/messages/ConversationList";
import { MessageThread } from "@/components/messages/MessageThread";
import { RecallAlertModal } from "@/components/hygienist/RecallAlertModal";
import { useAutoRefresh } from "@/components/shell/use-auto-refresh";
import { sendPatientMessage } from "@/lib/actions/send-message";
import { markConversationDone } from "@/lib/actions/mark-thread-done";
import type { ConversationWithUnread } from "@/lib/data/messaging";
import { cn } from "@/lib/cn";

export interface MessagesViewProps {
  conversations: ConversationWithUnread[];
  /** Opened first, from a link in the bell. */
  initialThreadId?: string;
}

/** The practice's shared inbox: threads on the left, the open one on the right. */
export function MessagesView({ conversations, initialThreadId }: MessagesViewProps) {
  const router = useRouter();
  // New messages turn up without anyone reloading.
  useAutoRefresh(20_000);
  const linked = conversations.some((c) => c.id === initialThreadId) ? initialThreadId! : null;
  const [selectedId, setSelectedId] = useState<string | null>(linked ?? conversations[0]?.id ?? null);
  const [recallModalOpen, setRecallModalOpen] = useState(false);
  const [threadOpenOnMobile, setThreadOpenOnMobile] = useState(linked !== null);

  const selected = conversations.find((c) => c.id === selectedId) ?? null;

  return (
    <Card className="overflow-hidden">
      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,280px)_minmax(0,1fr)] md:divide-x md:divide-border">
        <div
          className={cn(
            "flex flex-col overflow-y-auto md:h-[calc(100dvh-14rem)] md:min-h-[26rem]",
            threadOpenOnMobile && "hidden md:flex",
          )}
        >
          <ConversationList
            conversations={conversations}
            selectedId={selectedId}
            onSelect={(id) => {
              setSelectedId(id);
              setThreadOpenOnMobile(true);
            }}
          />
        </div>

        <div
          className={cn(
            "h-[calc(100dvh-16rem)] min-h-[26rem] md:h-[calc(100dvh-14rem)]",
            !threadOpenOnMobile && "hidden md:block",
          )}
        >
          {selected ? (
            <div className="flex h-full flex-col">
              <button
                type="button"
                onClick={() => setThreadOpenOnMobile(false)}
                className="min-h-11 border-b border-border px-4 py-2 text-left text-xs font-medium text-text-secondary hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-brand-blue)] md:hidden"
              >
                ← All conversations
              </button>
              <MessageThread
                // Its own draft per patient, so half a message can't go to someone else.
                key={selected.id}
                patient={selected.patient}
                messages={selected.messages}
                isWaiting={selected.unreadCount > 0}
                onSend={async (body) => {
                  const result = await sendPatientMessage(selected.patientId, body);
                  if (result.ok) router.refresh();
                  return result;
                }}
                onDone={async () => {
                  const result = await markConversationDone(selected.id);
                  if (result.ok) router.refresh();
                  return result;
                }}
                onSendRecallAlert={() => setRecallModalOpen(true)}
              />
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
              <ChatIconFilled className="h-8 w-8" aria-hidden="true" />
              <p className="text-sm font-medium text-text-primary">Select a conversation</p>
              <p className="max-w-[240px] text-xs text-text-secondary">
                Choose a patient from the list to view and reply to their messages.
              </p>
            </div>
          )}
        </div>
      </div>

      {selected && (
        <RecallAlertModal
          key={selected.patientId}
          open={recallModalOpen}
          onClose={() => setRecallModalOpen(false)}
          patient={selected.patient}
          onSent={() => router.refresh()}
        />
      )}
    </Card>
  );
}
