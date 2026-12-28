import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";

const LINK =
  "touch-link rounded-[var(--radius-sm)] text-sm font-medium text-[var(--color-brand-blue-text)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]";

/** Shown for a password link that has been used, replaced or timed out. */
export function LinkExpired() {
  return (
    <Card className="p-2">
      <CardHeader className="flex-col items-start gap-1 pt-4">
        <CardTitle className="text-xl">This link no longer works</CardTitle>
        <CardDescription>
          Each link works once and for a limited time. If the practice sent it to you, ask them for a new one.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-x-6 gap-y-2">
        <Link href="/forgot-password" className={LINK}>
          Ask for a new link
        </Link>
        <Link href="/login" className={LINK}>
          Back to sign in
        </Link>
      </CardContent>
    </Card>
  );
}
