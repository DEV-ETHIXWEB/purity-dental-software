import Link from "next/link";
import { connection } from "next/server";
import { Logo } from "@/components/ui/Logo";
import { buttonClasses } from "@/components/ui/Button";
import { SearchIcon } from "@/components/ui/icons/purity-raster-icons";

/** The page for an address that doesn't exist. */
export default async function NotFound() {
  // Rendered per visit, like the sign-in pages: scripts on a page built ahead
  // of time don't carry the visit's security code and would be blocked.
  await connection();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background px-4 text-center">
      <Link href="/" className="rounded-[var(--radius-md)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]">
        <Logo height={44} />
      </Link>

      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-surface-sunken text-text-secondary">
        <SearchIcon className="h-8 w-8" aria-hidden="true" />
      </div>

      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold text-text-primary">Page not found</h1>
        <p className="max-w-sm text-sm text-text-secondary">
          The page you&apos;re looking for doesn&apos;t exist or may have moved.
        </p>
      </div>

      <Link href="/" className={buttonClasses()}>
        Back to dashboard
      </Link>
    </div>
  );
}
