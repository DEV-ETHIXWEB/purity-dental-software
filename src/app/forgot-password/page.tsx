import type { Metadata } from "next";
import { connection } from "next/server";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { emailConfigured } from "@/lib/email";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";

export const metadata: Metadata = {
  title: "Forgot Password",
  description: "Request a password reset link for your Purity account.",
};

/**
 * Nothing here is different per visitor, so Next.js would build this page once.
 * Each visit has its own security code for scripts (see `src/middleware.ts`),
 * and a page built ahead of time can't carry it: its scripts would be blocked.
 * `connection()` keeps it rendered per visit.
 */
export default async function ForgotPasswordPage() {
  await connection();
  return (
    <AuthLayout>
      <ForgotPasswordForm emailsLinks={emailConfigured()} />
    </AuthLayout>
  );
}
