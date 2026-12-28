"use client";

import { useEffect, useRef, useState } from "react";
import { BellRing, Check, Send } from "lucide-react";
import { ChatIconFilled } from "@/components/ui/icons/purity-icons";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { VisuallyHiddenLabel } from "@/components/ui/Input";
import { patientFullName } from "@/lib/patient-format";
import type { ConversationWithUnread, ThreadMessage } from "@/lib/data/messaging";
import { cn } from "@/lib/cn";
import { formatClinicDateTime } from "@/lib/datetime";
import { useClinicTimeZone } from "@/components/shell/ClinicTimeZone";

type Outcome = Promise<{ ok: boolean; error?: string }>;

export interface MessageThreadProps {
  patient: ConversationWithUnread["patient"];
  messages: ThreadMessage[];
  /** The patient is waiting for an answer. */
  isWaiting: boolean;
  onSend: (body: string) => Outcome;
  onDone: () => Outcome;
  onSendRecallAlert: () => void;
}

/** One patient's messages with the box to answer them. */
export function MessageThread({
  patient,
  messages,
  isWaiting,
  onSend,
  onDone,
  onSendRecallAlert,
}: MessageThreadProps) {
  const timeZone = useClinicTimeZone();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const name = patientFullName(patient);
  const isOverdue = (patient.recallStatus ?? "").toLowerCase().includes("overdue");

  useEffect(() => {
    // Only this panel: `scrollIntoView` would drag the whole page along.
    const scroller = scrollerRef.current;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [messages.length]);

  async function run(action: () => Outcome, onSaved?: () => void) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      if (result.ok) onSaved?.();
      else setError(result.error ?? "That didn't go through. Please try again.");
    } catch {
      setError("That didn't go through. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const body = draft.trim();
    if (body) void run(() => onSend(body), () => setDraft(""));
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-border p-4">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={name} src={patient.photoUrl} size="sm" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-text-primary">{name}</p>
            <p className="truncate text-xs text-text-secondary">{patient.phone}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Staff can always write, but not everyone can read it here or answer. Say so before they wait on a reply. */}
          {!patient.canSignIn ? (
            <Badge tone="neutral">No login</Badge>
          ) : (
            !patient.canMessageCareTeam && <Badge tone="neutral">Can&apos;t reply</Badge>
          )}
          {isWaiting && (
            <Button variant="outline" size="sm" disabled={busy} onClick={() => run(onDone)}>
              <Check className="h-4 w-4" aria-hidden="true" />
              No reply needed
            </Button>
          )}
          {isOverdue && (
            <Button variant="outline" size="sm" onClick={onSendRecallAlert}>
              <BellRing className="h-4 w-4" aria-hidden="true" />
              Recall reminder
            </Button>
          )}
        </div>
      </div>

      <div
        ref={scrollerRef}
        // Focusable, so the thread can be scrolled from a keyboard.
        tabIndex={0}
        role="region"
        aria-label={`Messages with ${name}`}
        className="min-h-0 flex-1 overflow-y-auto p-4 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <ChatIconFilled className="h-8 w-8" aria-hidden="true" />
            <p className="text-sm font-medium text-text-primary">No messages yet</p>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {messages.map((message) => {
              const fromPractice = message.sender === "PROVIDER";
              return (
                <li key={message.id} className={cn("flex flex-col", fromPractice ? "items-end" : "items-start")}>
                  <span className="mb-1 text-xs text-text-secondary">
                    {fromPractice ? (message.senderName ?? "The practice") : name} ·{" "}
                    {formatClinicDateTime(message.sentAt, timeZone)}
                  </span>
                  <div
                    className={cn(
                      "max-w-[85%] whitespace-pre-wrap rounded-[var(--radius-lg)] px-4 py-2.5 text-sm [overflow-wrap:anywhere] sm:max-w-[70%]",
                      fromPractice ? "bg-[var(--color-brand-blue-text)] text-white" : "bg-surface-muted text-text-primary",
                    )}
                  >
                    {message.body}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <form onSubmit={handleSubmit} className="border-t border-border p-4">
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <VisuallyHiddenLabel htmlFor="message-composer">Message to {name}</VisuallyHiddenLabel>
            <textarea
              id="message-composer"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) handleSubmit(e);
              }}
              rows={1}
              maxLength={4000}
              placeholder={`Message ${name}…`}
              className="block w-full resize-none rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2.5 text-sm text-text-primary placeholder:text-text-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
            />
          </div>
          <Button type="submit" size="icon" aria-label="Send message" disabled={!draft.trim() || busy}>
            <Send className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
        {error && (
          <p role="alert" className="mt-2 text-sm text-error-text">
            {error}
          </p>
        )}
      </form>
    </div>
  );
}
