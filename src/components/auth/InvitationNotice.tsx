"use client";

import { useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { InvitationResult } from "@/lib/invitations";

/**
 * What happened to a password link: emailed, or here to copy when the practice
 * has no email set up. It can't be shown again, only replaced by a new one.
 */
export function InvitationNotice({
  invitation,
  email,
  onDone,
  children,
}: {
  invitation: InvitationResult;
  email: string;
  onDone: () => void;
  children?: ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const { link } = invitation;

  return (
    <div role="status" className="flex flex-col gap-3 rounded-[var(--radius-lg)] bg-info-bg p-4">
      <p className="text-sm text-text-primary [overflow-wrap:anywhere]">
        {link ? (
          <>
            Send this link to <strong>{email}</strong> so they can choose a password. It works once, for 7 days.
          </>
        ) : (
          <>
            A link to choose a password was emailed to <strong>{email}</strong>. It works for 7 days.
          </>
        )}
      </p>
      {children}
      {link && (
        <input
          readOnly
          aria-label="Password link"
          value={link}
          onFocus={(e) => e.target.select()}
          className="h-10 w-full rounded-[var(--radius-md)] border border-border bg-surface px-3 font-mono text-xs text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
        />
      )}
      <div className="flex gap-2">
        {link && (
          <Button
            size="sm"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setCopied(true);
              } catch {
                // No clipboard access: the field above can still be selected.
              }
            }}
          >
            {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
            {copied ? "Copied" : "Copy link"}
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}
