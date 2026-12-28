import Link from "next/link";
import { ChatIconFilled } from "@/components/ui/icons/purity-icons";
import { PhoneIcon } from "@/components/ui/icons/purity-raster-icons";
import { telHref } from "@/lib/validation/contact";

const BUTTON =
  "inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-lg)] border border-border bg-surface px-4 text-sm font-medium text-text-primary transition-colors hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]";

export interface PracticeContact {
  /** Whether the practice lets this patient write to the care team. */
  canMessage: boolean;
  /** The practice's own number, when they have entered one. */
  phone: string | null;
}

/** The ways this patient can reach the practice. Only offers ones that work. */
export function ContactButtons({ canMessage, phone }: PracticeContact) {
  const tel = telHref(phone);
  if (!canMessage && !tel) {
    return <p className="text-sm text-text-secondary">Please ask at the front desk on your next visit.</p>;
  }
  return (
    <div className="flex flex-wrap gap-2">
      {canMessage && (
        <Link href="/patient/messages" className={BUTTON}>
          <ChatIconFilled className="h-4 w-4" aria-hidden="true" />
          Message us
        </Link>
      )}
      {tel && (
        <a href={tel} className={BUTTON}>
          <PhoneIcon className="h-4 w-4" aria-hidden="true" />
          Call {phone}
        </a>
      )}
    </div>
  );
}
