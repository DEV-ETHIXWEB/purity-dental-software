"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { resetPassword, type ResetPasswordResult } from "@/lib/actions/password-reset";
import { formProps } from "@/lib/form-props";
import { PASSWORD_HINT } from "@/lib/validation/auth";

export interface ResetPasswordFormProps {
  token: string;
  /** Someone the practice has just invited, choosing their first password. */
  isNewAccount: boolean;
  /** Invited patients confirm who they are: their link may have been handed over on paper. */
  asksBirthDate: boolean;
}

export function ResetPasswordForm({ token, isNewAccount, asksBirthDate }: ResetPasswordFormProps) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<ResetPasswordResult | null>(null);
  const isDone = result?.status === "success";
  const fieldErrors = result?.status === "error" ? (result.fieldErrors ?? {}) : {};

  async function handleSubmit(formData: FormData) {
    if (submitting || isDone) return;
    formData.set("token", token);
    setSubmitting(true);
    setResult(null);
    const answer = await resetPassword(formData).catch(() => ({
      status: "error" as const,
      message: "Couldn't save your password. Please try again.",
    }));
    setResult(answer);
    setSubmitting(false);
    if (answer.status === "success") window.setTimeout(() => router.push("/login"), 1500);
  }

  return (
    <Card className="p-2">
      <CardHeader className="flex-col items-start gap-1 pt-4">
        <CardTitle className="text-xl">{isNewAccount ? "Set up your account" : "Set a new password"}</CardTitle>
        <CardDescription>
          {isNewAccount
            ? "Choose a password. You'll use it with your email to sign in."
            : "Choose a new password for your account."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate {...formProps(handleSubmit)} className="flex flex-col gap-5">
          <div className="flex flex-col gap-4">
            {asksBirthDate && (
              <div className="flex flex-col gap-1.5">
                <Input
                  label="Your date of birth"
                  name="dateOfBirth"
                  type="date"
                  autoComplete="bday"
                  required
                  aria-invalid={fieldErrors.dateOfBirth ? true : undefined}
                  hint="So we know it's you."
                />
                {fieldErrors.dateOfBirth && (
                  <p role="alert" className="text-xs font-medium text-error-text">
                    {fieldErrors.dateOfBirth}
                  </p>
                )}
              </div>
            )}
            <PasswordInput
              label="New password"
              name="password"
              autoComplete="new-password"
              required
              hint={PASSWORD_HINT}
              error={fieldErrors.password}
            />
            <PasswordInput
              label="Confirm new password"
              name="confirmPassword"
              autoComplete="new-password"
              required
              error={fieldErrors.confirmPassword}
            />
          </div>

          {result?.status === "error" && !result.fieldErrors && (
            <p
              role="alert"
              className="rounded-[var(--radius-md)] bg-error-bg px-3 py-2 text-sm font-medium text-error-text"
            >
              {result.message}
            </p>
          )}
          {isDone && (
            <p
              role="status"
              className="flex items-center gap-2 rounded-[var(--radius-md)] bg-surface-sunken px-3 py-2 text-sm font-medium text-text-primary"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              Your password is set. Taking you to sign in…
            </p>
          )}

          <div className="flex flex-col gap-3">
            <Button type="submit" disabled={submitting || isDone} className="justify-center">
              {submitting && (
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              )}
              {submitting ? "Saving…" : "Save password"}
            </Button>
            <Link
              href="/login"
              className="rounded-[var(--radius-sm)] text-center text-sm font-medium text-text-secondary hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
            >
              Back to sign in
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
