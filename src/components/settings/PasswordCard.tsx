"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { changeMyPassword, type ChangePasswordResult } from "@/lib/actions/change-password";
import { PASSWORD_HINT } from "@/lib/validation/auth";

const EMPTY = { currentPassword: "", password: "", confirmPassword: "" };

/** Changes your own password. On every settings page. */
export function PasswordCard() {
  const [values, setValues] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<ChangePasswordResult | null>(null);

  function field(name: keyof typeof EMPTY) {
    return {
      value: values[name],
      error: result?.fieldErrors?.[name],
      onChange: (event: { target: { value: string } }) =>
        setValues((current) => ({ ...current, [name]: event.target.value })),
    };
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setResult(null);
    const answer = await changeMyPassword(values).catch(() => ({
      ok: false,
      error: "Couldn't change your password. Please try again.",
    }));
    setResult(answer);
    if (answer.ok) setValues(EMPTY);
    setSaving(false);
  }

  return (
    <Card>
      <CardHeader className="flex-col items-start">
        <CardTitle>Password</CardTitle>
        <CardDescription>Changing it signs you out on every other device.</CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 items-start gap-4 sm:max-w-xl sm:grid-cols-2">
            <div className="sm:col-span-2 sm:max-w-[calc(50%-0.5rem)]">
              <PasswordInput label="Current password" autoComplete="current-password" {...field("currentPassword")} />
            </div>
            <PasswordInput
              label="New password"
              autoComplete="new-password"
              hint={PASSWORD_HINT}
              {...field("password")}
            />
            <PasswordInput label="Confirm new password" autoComplete="new-password" {...field("confirmPassword")} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={saving} className="min-h-11">
              {saving ? "Changing…" : "Change password"}
            </Button>
            {result?.ok && (
              <p role="status" className="text-sm font-medium text-success-text">
                Password changed.
              </p>
            )}
            {result?.error && (
              <p role="alert" className="text-sm text-error-text">
                {result.error}
              </p>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
