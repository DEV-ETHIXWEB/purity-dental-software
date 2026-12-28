"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil, Plus, UserPlus, X } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/cn";
import { InvitationNotice } from "@/components/auth/InvitationNotice";
import { Modal } from "@/components/ui/Modal";
import {
  createProvider,
  resendProviderInvitation,
  setProviderActive,
  upcomingVisitCount,
  updateProvider,
} from "@/lib/actions/manage-providers";
import type { InvitationResult } from "@/lib/invitations";
import type { UserRole } from "@/generated/prisma/client";
import type { TeamMember } from "@/lib/provider";
import { attempt } from "@/lib/attempt";

export interface ProvidersManagerProps {
  providers: TeamMember[];
}

const ROLE_LABEL: Record<string, string> = { DENTIST: "Dentist", HYGIENIST: "Hygienist" };
const STAGGER = ["stagger-0", "stagger-1", "stagger-2", "stagger-3", "stagger-4", "stagger-5"];

const SELECT_CLASSES =
  "h-10 rounded-[var(--radius-md)] border border-border bg-surface px-3 text-sm text-text-primary transition-colors duration-200 ease-out hover:border-border-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]";
const FIELD_CLASSES =
  "transition-colors duration-200 ease-out hover:border-border-strong focus:border-[var(--color-brand-blue)]";

/** The front desk's clinician list: add one, correct their details, or switch them off when they leave. */
export function ProvidersManager({ providers }: ProvidersManagerProps) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invited, setInvited] = useState<{
    email: string;
    invitation: InvitationResult;
    prescribingOff: boolean;
  } | null>(null);
  /** The clinician about to be disabled, and how many booked visits that leaves behind. */
  const [disabling, setDisabling] = useState<{ provider: TeamMember; visits: number } | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<UserRole>("DENTIST");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [togglingId, setTogglingId] = useState<string | null>(null);

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await createProvider({ name, email, role });
      if (result.ok && result.invitation) {
        setInvited({
          email: email.trim().toLowerCase(),
          invitation: result.invitation,
          prescribingOff: result.prescribingOff ?? false,
        });
        setName("");
        setEmail("");
        setRole("DENTIST");
        setAdding(false);
        router.refresh();
      } else {
        setError(result.error ?? "Couldn't add that clinician.");
      }
    } catch {
      setError("Couldn't add that clinician. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleResend(provider: TeamMember) {
    setTogglingId(provider.id);
    setError(null);
    try {
      const result = await resendProviderInvitation(provider.id);
      if (result.ok && result.invitation) {
        setInvited({ email: provider.email, invitation: result.invitation, prescribingOff: false });
      } else {
        setError(result.error ?? "Couldn't make that link.");
      }
    } catch {
      setError("Couldn't make that link. Please try again.");
    } finally {
      setTogglingId(null);
    }
  }

  function startEdit(provider: TeamMember) {
    setEditingId(provider.id);
    setEditName(provider.name);
    setEditEmail(provider.email);
    setError(null);
  }

  async function handleSaveEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingId || busy) return;
    setBusy(true);
    setError(null);
    const result = await attempt(updateProvider({ providerId: editingId, name: editName, email: editEmail }));
    setBusy(false);
    if (result.ok) {
      setEditingId(null);
      router.refresh();
    } else {
      setError(result.error ?? "Couldn't save those changes.");
    }
  }

  async function setActive(provider: TeamMember, isActive: boolean) {
    setTogglingId(provider.id);
    setError(null);
    try {
      const result = await setProviderActive(provider.id, isActive);
      if (result.ok) router.refresh();
      else setError(result.error ?? "Couldn't update that account.");
    } catch {
      setError("Couldn't update that account. Please try again.");
    } finally {
      setTogglingId(null);
      setDisabling(null);
    }
  }

  /** Disabling ends their session at once, so it asks first and says what is still booked. */
  async function askToDisable(provider: TeamMember) {
    setTogglingId(provider.id);
    setError(null);
    try {
      setDisabling({ provider, visits: await upcomingVisitCount(provider.id) });
    } catch {
      setError("Couldn't check their bookings. Please try again.");
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-text-secondary">
          {providers.length} clinician{providers.length === 1 ? "" : "s"} on the team
        </p>
        <Button
          onClick={() => {
            setAdding((v) => !v);
            setError(null);
          }}
          aria-expanded={adding}
          className="min-h-11 transition-all duration-200 ease-out hover:shadow-card-hover active:scale-[0.98] motion-reduce:active:scale-100"
        >
          {adding ? <X className="h-4 w-4" aria-hidden="true" /> : <UserPlus className="h-4 w-4" aria-hidden="true" />}
          {adding ? "Cancel" : "Add clinician"}
        </Button>
      </div>

      {invited && (
        <InvitationNotice
          invitation={invited.invitation}
          email={invited.email}
          onDone={() => setInvited(null)}
        >
          {invited.prescribingOff && (
            <p className="text-sm text-text-secondary">
              They can&apos;t prescribe until an admin turns on{" "}
              <strong className="text-text-primary">Prescribe</strong> for them in Admin &gt; Staff.
            </p>
          )}
        </InvitationNotice>
      )}

      {adding && (
        <form
          onSubmit={handleCreate}
          className="animate-scale-in flex flex-col gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-4 shadow-card"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="Full name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Dr. Raj Kapoor"
              required
              className={FIELD_CLASSES}
            />
            <Input
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="raj@example.com"
              required
              className={FIELD_CLASSES}
            />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="provider-role" className="text-sm font-medium text-text-primary">
                Role
              </label>
              <select
                id="provider-role"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className={SELECT_CLASSES}
              >
                <option value="DENTIST">Dentist</option>
                <option value="HYGIENIST">Hygienist</option>
              </select>
            </div>
          </div>
          {error && (
            <p role="alert" className="animate-rise-in text-sm text-error-text">
              {error}
            </p>
          )}
          <Button
            type="submit"
            disabled={busy}
            className="min-h-11 self-start transition-all duration-200 ease-out hover:shadow-card-hover active:scale-[0.98] motion-reduce:active:scale-100"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                Creating…
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create account
              </>
            )}
          </Button>
        </form>
      )}

      {error && !adding && !editingId && (
        <p role="alert" className="animate-rise-in text-sm text-error-text">
          {error}
        </p>
      )}

      <ul className="flex flex-col gap-2">
        {providers.map((provider, i) => (
          <li
            key={provider.id}
            className={cn(
              "animate-rise-in flex flex-wrap items-center gap-x-3 gap-y-3 rounded-[var(--radius-lg)] border border-border bg-surface p-3 shadow-card",
              "transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-border-strong hover:shadow-card-hover motion-reduce:hover:translate-y-0",
              !provider.isActive && "opacity-70",
              STAGGER[i] ?? "stagger-5",
            )}
          >
            {editingId === provider.id ? (
              <form onSubmit={handleSaveEdit} className="flex w-full flex-col gap-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input
                    label="Full name"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    required
                    className={FIELD_CLASSES}
                  />
                  <Input
                    label="Email"
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    required
                    className={FIELD_CLASSES}
                  />
                </div>
                {error && (
                  <p role="alert" className="animate-rise-in text-sm text-error-text">
                    {error}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" size="sm" disabled={busy}>
                    {busy && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                    Save
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                   
                    onClick={() => setEditingId(null)}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            ) : (
              <>
                <Avatar name={provider.name} src={provider.avatarUrl ?? undefined} size="sm" />
                <div className="min-w-0 flex-1 basis-44">
                  <p className="truncate text-sm font-medium text-text-primary">{provider.name}</p>
                  <p className="truncate text-xs text-text-secondary">{provider.email}</p>
                </div>
                <Badge tone={provider.role === "DENTIST" ? "brand-blue" : "brand-teal"} className="shrink-0">
                  {ROLE_LABEL[provider.role] ?? provider.role}
                </Badge>
                <Badge
                  tone={!provider.isActive ? "neutral" : provider.passwordSetAt ? "success" : "warning"}
                  className="shrink-0"
                >
                  {!provider.isActive ? "Disabled" : provider.passwordSetAt ? "Active" : "Invited"}
                </Badge>
                <div className="flex flex-wrap gap-2">
                  {provider.isActive && !provider.passwordSetAt && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={togglingId === provider.id}
                      onClick={() => handleResend(provider)}
                    >
                      Send link again
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                   
                    onClick={() => startEdit(provider)}
                    aria-label={`Edit ${provider.name}`}
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`${provider.isActive ? "Disable" : "Enable"} ${provider.name}`}
                    disabled={togglingId === provider.id}
                    onClick={() => (provider.isActive ? askToDisable(provider) : setActive(provider, true))}
                  >
                    {togglingId === provider.id && (
                      <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    )}
                    {provider.isActive ? "Disable" : "Enable"}
                  </Button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>

      <Modal
        open={disabling !== null}
        onClose={() => setDisabling(null)}
        title={`Disable ${disabling?.provider.name ?? "this account"}?`}
        description="They're signed out now and can't sign in again. Their records stay."
        footer={
          <>
            <Button variant="outline" onClick={() => setDisabling(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={togglingId !== null}
              onClick={() => disabling && setActive(disabling.provider, false)}
            >
              Disable account
            </Button>
          </>
        }
      >
        <p className="text-sm text-text-primary">
          {disabling && disabling.visits > 0
            ? `${disabling.visits} upcoming ${disabling.visits === 1 ? "visit is" : "visits are"} still booked with them. Move or cancel ${disabling.visits === 1 ? "it" : "them"} on the schedule.`
            : "They have no upcoming visits."}
        </p>
      </Modal>
    </div>
  );
}
