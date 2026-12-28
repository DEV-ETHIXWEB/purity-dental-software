"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { Loader2, CheckCircle2 } from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { requestPasswordReset } from "@/lib/actions/password-reset";
import { formProps } from "@/lib/form-props";

export function ForgotPasswordForm({ emailsLinks }: { emailsLinks: boolean }) {
  const formId = useId();
  const [status, setStatus] = useState<"idle" | "submitting" | "done">("idle");
  const [message, setMessage] = useState<string | null>(null);

  async function handleSubmit(formData: FormData) {
    setStatus("submitting");
    const result = await requestPasswordReset(formData).catch(() => ({
      status: "error" as const,
      message: "Couldn't send your request. Please try again.",
    }));
    setMessage(result.message);
    // A mistyped address can be put right and sent again.
    setStatus(result.status === "success" ? "done" : "idle");
  }

  return (
    <Card className="p-2">
      <CardHeader className="flex-col items-start gap-1 pt-4">
        <CardTitle className="text-xl">Reset your password</CardTitle>
        <CardDescription>
          {emailsLinks
            ? "Enter your account email and we'll send you a link to choose a new password."
            : "Enter your account email. This practice doesn't send reset emails yet, so if you're in a hurry, contact them: a member of staff can give you a link."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate {...formProps(handleSubmit)} className="flex flex-col gap-5">
          <fieldset disabled={status === "submitting" || status === "done"} className="flex flex-col gap-4">
            <legend className="sr-only">Request password reset</legend>
            <Input
              id={`${formId}-email`}
              label="Email"
              name="email"
              type="email"
              autoComplete="email"
              required
              placeholder="you@example.com"
            />
          </fieldset>

          {message && (
            <p
              role={status === "done" ? "status" : "alert"}
              className={cn(
                "flex items-center gap-2 rounded-[var(--radius-md)] px-3 py-2 text-sm font-medium",
                status === "done" ? "bg-surface-sunken text-text-primary" : "bg-error-bg text-error-text",
              )}
            >
              {status === "done" && <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />}
              {message}
            </p>
          )}

          <div className="flex flex-col gap-3">
            <Button type="submit" disabled={status === "submitting" || status === "done"} className="justify-center">
              {status === "submitting" && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              {status === "submitting" ? "Sending…" : "Send reset link"}
            </Button>
            <Link
              href="/login"
              className="text-center text-sm font-medium text-text-secondary hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)] rounded-[var(--radius-sm)]"
            >
              Back to sign in
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
