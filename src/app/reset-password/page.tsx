import type { Metadata } from "next";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { LinkExpired } from "@/components/auth/LinkExpired";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";
import { findPasswordLink, needsBirthDate } from "@/lib/auth/password-links";

export const metadata: Metadata = {
  title: "Choose a Password",
  description: "Choose a password for your Purity account.",
  // The address holds the link's secret, so it is never passed on to another site.
  referrer: "no-referrer",
};

/** Where password links land: a reset asked for on the sign-in page, or an invitation from the practice. */
export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const { token } = await searchParams;
  const rawToken = typeof token === "string" ? token : "";
  const link = await findPasswordLink(rawToken).catch(() => null);
  return (
    <AuthLayout>
      {link ? (
        <ResetPasswordForm
          token={rawToken}
          isNewAccount={link.user.passwordSetAt === null}
          asksBirthDate={needsBirthDate(link)}
        />
      ) : (
        <LinkExpired />
      )}
    </AuthLayout>
  );
}
