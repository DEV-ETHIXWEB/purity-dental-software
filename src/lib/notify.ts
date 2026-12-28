import "server-only";
import { prisma } from "@/lib/prisma";
import { appUrl } from "@/lib/env";
import { emailConfigured, sendEmail } from "@/lib/email";
import { RATE_LIMITS, hitRateLimit } from "@/lib/auth/rate-limit";
import { formatClinicDayLong, formatClinicTime } from "@/lib/datetime";
import { preferenceIsOn } from "@/lib/notification-preferences";
import { reportFailure } from "@/lib/report-failure";

/**
 * Emails sent because something happened: a visit changed, a message or a bill
 * arrived. Run them inside `after()` so nobody waits on a mail server, and
 * never let one fail the action that caused it.
 *
 * Bodies follow the rule in `lib/email.ts`: say that something is waiting,
 * never what it says.
 */

export type VisitChange = "booked" | "moved" | "cancelled" | "reminder";

const PATIENT_SUBJECT: Record<VisitChange, string> = {
  booked: "Your visit is booked",
  moved: "Your visit has moved",
  cancelled: "Your visit is cancelled",
  reminder: "Your visit is coming up",
};

/** Tells a patient about their visit. Resolves to whether an email went out. */
export async function notifyPatientVisit(appointmentId: string, change: VisitChange): Promise<boolean> {
  try {
    if (!emailConfigured()) return false;
    const visit = await prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        startTime: true,
        provider: { select: { name: true } },
        organization: { select: { name: true, phone: true, addressLine: true, timezone: true } },
        patient: {
          select: {
            firstName: true,
            email: true,
            user: { select: { isActive: true, passwordSetAt: true, notificationPreferences: true } },
          },
        },
      },
    });
    if (!visit?.patient.email) return false;
    if (!preferenceIsOn(visit.patient.user?.notificationPreferences, "notif-appts")) return false;

    const { organization: practice, patient, startTime } = visit;
    const when = `${formatClinicDayLong(startTime, practice.timezone)} at ${formatClinicTime(startTime, practice.timezone)}`;
    const canSignIn = Boolean(patient.user?.isActive && patient.user.passwordSetAt);
    const changeIt = canSignIn
      ? "You can move or cancel it in your account."
      : practice.phone
        ? `If you need to change it, call us on ${practice.phone}.`
        : "If you need to change it, please contact the practice.";
    const where = practice.addressLine ? [`We're at ${practice.addressLine}.`] : [];

    const paragraphs: Record<VisitChange, string[]> = {
      booked: [`Hi ${patient.firstName}, you're booked with ${visit.provider.name} on ${when}.`, ...where, changeIt],
      moved: [`Hi ${patient.firstName}, your visit with ${visit.provider.name} is now on ${when}.`, ...where, changeIt],
      cancelled: [
        `Hi ${patient.firstName}, your visit with ${visit.provider.name} on ${when} has been cancelled.`,
        canSignIn ? "You can book another time in your account." : "Please contact the practice to book another time.",
      ],
      reminder: [`Hi ${patient.firstName}, you're seeing ${visit.provider.name} on ${when}.`, ...where, changeIt],
    };

    return await sendEmail({
      to: visit.patient.email,
      subject: PATIENT_SUBJECT[change],
      heading: PATIENT_SUBJECT[change],
      paragraphs: paragraphs[change],
      action: canSignIn ? { label: "See my visits", url: `${appUrl()}/patient/appointments` } : undefined,
      practice,
    });
  } catch (error) {
    logFailure(error);
    return false;
  }
}

/** Emails a patient who has no login that they are due back. Resolves to whether it went out. */
export async function notifyPatientRecall(patientId: string): Promise<boolean> {
  try {
    if (!emailConfigured()) return false;
    const patient = await prisma.patient.findUnique({
      where: { id: patientId },
      select: { firstName: true, email: true, organization: { select: { name: true, phone: true } } },
    });
    if (!patient?.email) return false;
    const { organization: practice } = patient;
    return await sendEmail({
      to: patient.email,
      subject: "It's time for your next visit",
      heading: "It's time for your next visit",
      paragraphs: [
        `Hi ${patient.firstName}, you're due for a visit at ${practice.name}.`,
        practice.phone
          ? `Call us on ${practice.phone} and we'll find a time that suits you.`
          : "Please contact the practice and we'll find a time that suits you.",
      ],
      practice,
    });
  } catch (error) {
    logFailure(error);
    return false;
  }
}

/** Tells a clinician that a patient changed their schedule from the patient portal. */
export async function notifyClinicianVisit(
  appointmentId: string,
  change: Exclude<VisitChange, "reminder">,
): Promise<void> {
  try {
    if (!emailConfigured()) return;
    const visit = await prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        startTime: true,
        provider: { select: { email: true, isActive: true, role: true, notificationPreferences: true } },
        organization: { select: { name: true, phone: true, timezone: true } },
      },
    });
    if (!visit?.provider.isActive) return;
    if (!preferenceIsOn(visit.provider.notificationPreferences, "notif-appts")) return;

    const { timezone } = visit.organization;
    const when = `${formatClinicDayLong(visit.startTime, timezone)} at ${formatClinicTime(visit.startTime, timezone)}`;
    const heading = { booked: "A patient booked a visit", moved: "A patient moved a visit", cancelled: "A patient cancelled a visit" }[change];
    await sendEmail({
      to: visit.provider.email,
      subject: heading,
      heading,
      // No patient name: this is a work inbox, but it is still email.
      paragraphs: [change === "moved" ? `It is now on ${when}.` : `It ${change === "booked" ? "is" : "was"} on ${when}.`],
      action: {
        label: "Open my schedule",
        url: `${appUrl()}${visit.provider.role === "HYGIENIST" ? "/hygienist" : ""}/schedule`,
      },
      practice: visit.organization,
    });
  } catch (error) {
    logFailure(error);
  }
}

/** Tells a patient a message is waiting, at most once an hour. */
export async function notifyPatientMessage(patientId: string): Promise<void> {
  try {
    if (!emailConfigured()) return;
    const patient = await prisma.patient.findUnique({
      where: { id: patientId },
      select: {
        user: { select: { email: true, isActive: true, passwordSetAt: true, notificationPreferences: true } },
        organization: { select: { name: true, phone: true } },
      },
    });
    // The message can only be read in the portal, so there is no point without a login.
    if (!patient?.user?.isActive || !patient.user.passwordSetAt) return;
    if (!preferenceIsOn(patient.user.notificationPreferences, "notif-messages")) return;
    if (!(await hitRateLimit(`message-email:${patientId}`, RATE_LIMITS.messageEmail))) return;

    await sendEmail({
      to: patient.user.email,
      subject: "You have a new message",
      heading: "You have a new message",
      paragraphs: [`Your care team at ${patient.organization.name} has written to you.`],
      action: { label: "Read it", url: `${appUrl()}/patient/messages` },
      practice: patient.organization,
    });
  } catch (error) {
    logFailure(error);
  }
}

export type BillChange = "new" | "due" | "paid";

/** Tells a patient about a bill. Resolves to whether an email went out. */
export async function notifyPatientBill(invoiceId: string, change: BillChange): Promise<boolean> {
  try {
    if (!emailConfigured()) return false;
    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      select: {
        organization: { select: { name: true, phone: true } },
        patient: {
          select: {
            email: true,
            user: { select: { email: true, isActive: true, passwordSetAt: true, notificationPreferences: true } },
          },
        },
      },
    });
    if (!invoice) return false;
    const { organization: practice, patient } = invoice;
    const user = patient.user?.isActive && patient.user.passwordSetAt ? patient.user : null;
    if (user && !preferenceIsOn(user.notificationPreferences, "notif-billing")) return false;
    const to = user?.email ?? patient.email;
    // Without a login there is nowhere to read a new bill or a receipt, but a reminder can still ask for a call.
    if (!to || (!user && change !== "due")) return false;

    const heading = {
      new: "You have a new bill",
      due: "You have a bill to pay",
      paid: "Payment received",
    }[change];
    const body = {
      new: `A new bill from ${practice.name} is ready in your account.`,
      due: user
        ? `A bill from ${practice.name} is waiting in your account.`
        : `You have an unpaid bill at ${practice.name}. ${practice.phone ? `Please call us on ${practice.phone}` : "Please contact the practice"} to settle it.`,
      paid: `Thank you. ${practice.name} has received your payment, and your receipt is in your account.`,
    }[change];
    return await sendEmail({
      to,
      subject: heading,
      heading,
      paragraphs: [body],
      action: user ? { label: "See my bills", url: `${appUrl()}/patient/billing` } : undefined,
      practice,
    });
  } catch (error) {
    logFailure(error);
    return false;
  }
}

function logFailure(error: unknown): void {
  reportFailure("Notification", error);
}
