import { Banknote, CreditCard, FileCheck, Globe, HeartPulse, Wallet, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { PAYMENT_METHOD_LABEL } from "@/lib/invoice-rules";
import type { InvoicePaymentMethod } from "@/generated/prisma/client";

const METHOD_ICON: Record<InvoicePaymentMethod, LucideIcon> = {
  VISA: CreditCard,
  MASTERCARD: CreditCard,
  CARD: CreditCard,
  CARECREDIT: HeartPulse,
  HSA: HeartPulse,
  CASH: Banknote,
  CHECK: FileCheck,
  ONLINE: Globe,
  OTHER: Wallet,
};

/** How an invoice was paid. Shows nothing until it has been. */
export function PaymentMethodChip({
  method,
  className,
}: {
  method: InvoicePaymentMethod | null;
  className?: string;
}) {
  if (!method) return null;
  const Icon = METHOD_ICON[method];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs text-text-secondary", className)}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {PAYMENT_METHOD_LABEL[method]}
    </span>
  );
}
