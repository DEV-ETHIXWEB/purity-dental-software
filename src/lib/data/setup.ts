import "server-only";
import { emailConfigured } from "@/lib/email";
import { onlinePaymentsEnabled } from "@/lib/payments";
import { prisma } from "@/lib/prisma";

export interface SetupStep {
  title: string;
  /** What doesn't work until it's done. */
  why: string;
  isDone: boolean;
  /** Where to do it. Left out for what is set where the app is hosted. */
  href?: string;
}

/** What a practice needs before it can start, and what it still has switched off. */
export async function setupSteps(organizationId: string): Promise<SetupStep[]> {
  const [practice, fees, clinicians, frontDesk] = await Promise.all([
    prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { phone: true, addressLine: true },
    }),
    prisma.feeItem.count({ where: { organizationId, isActive: true } }),
    prisma.user.count({ where: { organizationId, isActive: true, role: { in: ["DENTIST", "HYGIENIST"] } } }),
    prisma.user.count({ where: { organizationId, isActive: true, role: "RECEPTIONIST" } }),
  ]);
  return [
    {
      title: "Add the practice's phone and address",
      why: "They go on invoices and emails, and on the patients' Call button.",
      isDone: Boolean(practice.phone && practice.addressLine),
      href: "/admin/practice",
    },
    {
      title: "Add your services and prices",
      why: "Staff pick from this list to log treatment and write invoices.",
      isDone: fees > 0,
      href: "/admin/practice",
    },
    {
      title: "Add a dentist or hygienist",
      why: "Visits can't be booked without someone to see.",
      isDone: clinicians > 0,
      href: "/admin/staff",
    },
    {
      title: "Add the front desk",
      why: "They book visits, register patients and take payments.",
      isDone: frontDesk > 0,
      href: "/admin/staff",
    },
    {
      title: "Connect email",
      why: "Reminders and password links aren't emailed yet. Whoever hosts the app turns this on.",
      isDone: emailConfigured(),
    },
    {
      title: "Connect Stripe for online payments",
      why: "Patients can't pay bills online yet. Whoever hosts the app turns this on.",
      isDone: onlinePaymentsEnabled(),
    },
  ];
}
