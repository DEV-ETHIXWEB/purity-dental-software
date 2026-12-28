"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import type { FeeItem } from "@/generated/prisma/client";
import { saveFeeItem, setFeeItemActive } from "@/lib/actions/manage-fees";
import { formatCentsAsCurrency } from "@/lib/billing-format";
import { parseMoney } from "@/lib/invoice-rules";

type Fee = Pick<FeeItem, "id" | "name" | "procedureCode" | "priceCents" | "isActive">;

const FAILED = "Couldn't save this. Please try again.";

/** The services staff pick from when they log treatment or write an invoice. */
export function PriceList({ fees }: { fees: Fee[] }) {
  const router = useRouter();
  /** The service being edited, or "new". Null while the window is closed. */
  const [editing, setEditing] = useState<Fee | "new" | null>(null);
  const [showRemoved, setShowRemoved] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const offered = fees.filter((fee) => fee.isActive);
  const removed = fees.filter((fee) => !fee.isActive);

  async function setActive(fee: Fee, isActive: boolean) {
    if (busyId) return;
    setBusyId(fee.id);
    setError(null);
    const result = await setFeeItemActive(fee.id, isActive).catch(() => ({ ok: false, error: FAILED }));
    setBusyId(null);
    if (result.ok) router.refresh();
    else setError(result.error ?? FAILED);
  }

  return (
    <Card>
      <CardHeader className="items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <CardTitle>Price list</CardTitle>
          <CardDescription>What staff choose from. Changing a price doesn&apos;t change bills already sent.</CardDescription>
        </div>
        <Button size="sm" className="shrink-0" onClick={() => setEditing("new")}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add service
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {error && (
          <p role="alert" className="text-sm text-error-text">
            {error}
          </p>
        )}
        {offered.length === 0 ? (
          <p className="rounded-[var(--radius-lg)] border border-dashed border-border py-8 text-center text-sm text-text-secondary">
            No services yet. Add the treatments you offer and what they cost.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {offered.map((fee) => (
              <FeeRow key={fee.id} fee={fee}>
                <Button variant="ghost" size="sm" aria-label={`Edit ${fee.name}`} onClick={() => setEditing(fee)}>
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove ${fee.name}`}
                  disabled={busyId === fee.id}
                  onClick={() => setActive(fee, false)}
                >
                  Remove
                </Button>
              </FeeRow>
            ))}
          </ul>
        )}

        {removed.length > 0 && (
          <div className="border-t border-border pt-3">
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={showRemoved}
              onClick={() => setShowRemoved((shown) => !shown)}
            >
              {showRemoved ? "Hide removed" : `Show removed (${removed.length})`}
            </Button>
            {showRemoved && (
              <ul className="mt-2 divide-y divide-border">
                {removed.map((fee) => (
                  <FeeRow key={fee.id} fee={fee}>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Put back ${fee.name}`}
                      disabled={busyId === fee.id}
                      onClick={() => setActive(fee, true)}
                    >
                      Put back
                    </Button>
                  </FeeRow>
                ))}
              </ul>
            )}
          </div>
        )}
      </CardContent>
      {editing && (
        <FeeWindow
          fee={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      )}
    </Card>
  );
}

function FeeRow({ fee, children }: { fee: Fee; children: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
      <div className="min-w-0 flex-1 basis-40">
        <p className="text-sm font-medium text-text-primary [overflow-wrap:anywhere]">{fee.name}</p>
        {fee.procedureCode && <p className="text-xs text-text-secondary">{fee.procedureCode}</p>}
      </div>
      <span className="text-sm tabular-nums text-text-primary">{formatCentsAsCurrency(fee.priceCents)}</span>
      <div className="flex">{children}</div>
    </li>
  );
}

function FeeWindow({ fee, onClose, onSaved }: { fee: Fee | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(fee?.name ?? "");
  const [code, setCode] = useState(fee?.procedureCode ?? "");
  const [price, setPrice] = useState(fee ? (fee.priceCents / 100).toFixed(2) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const priceCents = parseMoney(price);
    if (priceCents === null) {
      setError("Enter the price as an amount, for example 120 or 89.50.");
      return;
    }
    setSaving(true);
    setError(null);
    const result = await saveFeeItem({ id: fee?.id, name, procedureCode: code, priceCents }).catch(() => ({
      ok: false,
      error: FAILED,
    }));
    setSaving(false);
    if (result.ok) onSaved();
    else setError(result.error ?? FAILED);
  }

  return (
    <Modal
      open
      onClose={() => !saving && onClose()}
      title={fee ? "Edit service" : "Add a service"}
      className="max-w-md"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="fee-form" disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </>
      }
    >
      <form id="fee-form" noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Routine cleaning" />
        <div className="grid grid-cols-2 gap-4">
          <Input
            label="Price ($)"
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="0.00"
          />
          <Input
            label="Code (optional)"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="e.g. D1110"
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-error-text">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
