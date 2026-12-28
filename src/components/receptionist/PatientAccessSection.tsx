"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { InvitationNotice } from "@/components/auth/InvitationNotice";
import { useCan } from "@/components/auth/Permissions";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { sendPatientAccess, setPatientAccess, type PatientAccessResult } from "@/lib/actions/patient-access";
import type { PatientLogin } from "@/lib/data/patients";

export interface PatientAccessSectionProps {
  patientId: string;
  patientFirstName: string;
  /** The email on their record, offered as their sign-in email. */
  contactEmail: string | null;
  login: PatientLogin | null;
}

function describe(login: PatientLogin | null, name: string): { label: string; tone: BadgeTone; text: string } {
  if (!login) {
    return {
      label: "No login",
      tone: "neutral",
      text: `Invite ${name} to see visits, bills and records online.`,
    };
  }
  if (!login.isActive) return { label: "Off", tone: "neutral", text: `${name} can't sign in.` };
  if (!login.passwordSetAt) {
    return { label: "Invited", tone: "warning", text: `${name} hasn't chosen a password yet.` };
  }
  return { label: "On", tone: "success", text: `${name} can sign in to the patient portal.` };
}

/** Whether a patient can sign in, and everything the front desk does about it. */
export function PatientAccessSection({
  patientId,
  patientFirstName,
  contactEmail,
  login,
}: PatientAccessSectionProps) {
  const router = useRouter();
  const can = useCan();
  const [email, setEmail] = useState(login?.email ?? contactEmail ?? "");
  const [editing, setEditing] = useState(false);
  const [confirmingOff, setConfirmingOff] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ invitation: NonNullable<PatientAccessResult["invitation"]>; email: string } | null>(
    null,
  );

  if (!can("patients.register")) return null;
  const state = describe(login, patientFirstName);

  async function run(action: () => Promise<PatientAccessResult>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      if (!result.ok) {
        setError(result.error ?? "That didn't work. Please try again.");
        return;
      }
      if (result.invitation) setSent({ invitation: result.invitation, email: email.trim().toLowerCase() });
      setEditing(false);
      setConfirmingOff(false);
      router.refresh();
    } catch {
      setError("That didn't work. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const send = () => run(() => sendPatientAccess({ patientId, email }));

  return (
    <section className="p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-semibold tracking-tight text-text-primary">Online access</h3>
        <Badge tone={state.tone}>{state.label}</Badge>
      </div>
      <p className="mt-2 text-sm text-text-secondary">{state.text}</p>
      {login && !editing && (
        <p className="mt-1 text-sm text-text-primary [overflow-wrap:anywhere]">{login.email}</p>
      )}

      <div className="mt-3 flex flex-col gap-3">
        {sent ? (
          <InvitationNotice invitation={sent.invitation} email={sent.email} onDone={() => setSent(null)} />
        ) : confirmingOff ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="danger"
              size="sm"
              disabled={busy}
              onClick={() => run(() => setPatientAccess({ patientId, isActive: false }))}
            >
              Switch off now
            </Button>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => setConfirmingOff(false)}>
              Keep on
            </Button>
          </div>
        ) : login && !login.isActive ? (
          <Button
            variant="outline"
            size="sm"
            className="self-start"
            disabled={busy}
            onClick={() => run(() => setPatientAccess({ patientId, isActive: true }))}
          >
            Switch back on
          </Button>
        ) : !login || editing ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <Input
              label="Sign-in email"
              type="email"
              required
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? "Sending…" : login ? "Save and send link" : "Send invitation"}
              </Button>
              {login && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    setEmail(login.email);
                    setEditing(false);
                    setError(null);
                  }}
                >
                  Cancel
                </Button>
              )}
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void send()}>
              {busy ? "Sending…" : login.passwordSetAt ? "Send password link" : "Send again"}
            </Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setEditing(true)}>
              Change email
            </Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirmingOff(true)}>
              Switch off
            </Button>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-error-text">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
