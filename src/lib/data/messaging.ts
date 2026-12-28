import "server-only";
import { prisma } from "@/lib/prisma";
import { withDerivedVisitDates } from "@/lib/data/patients";
import { PATIENT_SUMMARY_SELECT, type PatientSummary } from "@/lib/patient-format";
import type { Conversation, Message, MessageSender, Patient } from "@/generated/prisma/client";

/** Message threads between patients and the practice. */

/** A message with the name of the staff member who wrote it, when one is on record. */
export type ThreadMessage = Pick<Message, "id" | "sender" | "body" | "sentAt"> & { senderName: string | null };

export interface ConversationWithUnread {
  id: string;
  patientId: string;
  unreadCount: number;
  patient: PatientSummary & Pick<Patient, "canMessageCareTeam" | "recallStatus"> & { canSignIn: boolean };
  messages: ThreadMessage[];
}

/** Threads the inbox shows, newest activity first. Older ones open from the patient's profile. */
const INBOX_THREADS = 100;

/**
 * Patient messages nobody has dealt with: everything they wrote since the
 * practice last replied or marked the thread done. There are no read
 * receipts, so "unread" means "still waiting".
 */
function waiting(messages: Pick<Message, "sender" | "sentAt">[], doneAt: Date | null): number {
  let count = 0;
  for (let i = messages.length - 1; i >= 0 && messages[i].sender === "PATIENT"; i--) {
    if (doneAt && messages[i].sentAt <= doneAt) break;
    count += 1;
  }
  return count;
}

export async function listConversations(organizationId: string): Promise<ConversationWithUnread[]> {
  const conversations = await prisma.conversation.findMany({
    where: { organizationId },
    include: {
      messages: { orderBy: { sentAt: "asc" } },
      patient: {
        select: {
          ...PATIENT_SUMMARY_SELECT,
          status: true,
          recallMonths: true,
          lastCleaningAt: true,
          canMessageCareTeam: true,
          user: { select: { isActive: true, passwordSetAt: true } },
        },
      },
    },
    // `sendMessage` stamps this on every message.
    orderBy: { updatedAt: "desc" },
    take: INBOX_THREADS,
  });

  const senderIds = new Set(conversations.flatMap((c) => c.messages.map((m) => m.senderUserId)));
  const [staff, patients] = await Promise.all([
    prisma.user.findMany({
      where: { organizationId, id: { in: [...senderIds].filter((id) => id !== null) } },
      select: { id: true, name: true },
    }),
    withDerivedVisitDates(
      organizationId,
      conversations.map((c) => c.patient),
    ),
  ]);
  const nameOf = new Map(staff.map((u) => [u.id, u.name]));

  return conversations.map((c, i) => {
    const { user, ...patient } = patients[i];
    return {
      id: c.id,
      patientId: c.patientId,
      unreadCount: waiting(c.messages, c.doneAt),
      patient: { ...patient, canSignIn: Boolean(user?.isActive && user.passwordSetAt) },
      messages: c.messages.map(({ id, sender, body, sentAt, senderUserId }) => ({
        id,
        sender,
        body,
        sentAt,
        senderName: (senderUserId && nameOf.get(senderUserId)) || null,
      })),
    };
  });
}

/** Takes a thread off the waiting list without a reply. */
export async function markThreadDone(organizationId: string, conversationId: string): Promise<boolean> {
  // `updatedAt` stays put, or closing old threads would shuffle the inbox.
  const closed = await prisma.$executeRaw`
    UPDATE "conversations" SET "doneAt" = ${new Date()}
    WHERE "id" = ${conversationId} AND "organizationId" = ${organizationId}
  `;
  return closed > 0;
}

/** Patient messages waiting for an answer, newest first. For the bell, which must stay quick. */
export async function threadsAwaitingReply(
  organizationId: string,
  limit: number,
): Promise<{ id: string; patientId: string; patientName: string; at: Date }[]> {
  return prisma.$queryRaw`
    SELECT c."id", c."patientId", p."firstName" || ' ' || p."lastName" AS "patientName", latest."sentAt" AS "at"
    FROM "conversations" c
    JOIN "patients" p ON p."id" = c."patientId"
    JOIN LATERAL (
      SELECT m."sender", m."sentAt" FROM "messages" m
      WHERE m."conversationId" = c."id" ORDER BY m."sentAt" DESC LIMIT 1
    ) latest ON latest."sender" = 'PATIENT'
    WHERE c."organizationId" = ${organizationId}
      AND (c."doneAt" IS NULL OR latest."sentAt" > c."doneAt")
    ORDER BY latest."sentAt" DESC
    LIMIT ${limit}
  `;
}

export async function messagesForConversation(
  organizationId: string,
  conversationId: string,
): Promise<Message[]> {
  return prisma.message.findMany({
    where: { conversationId, conversation: { organizationId } },
    orderBy: { sentAt: "asc" },
  });
}

export async function conversationForPatient(
  organizationId: string,
  patientId: string,
): Promise<Conversation | null> {
  return prisma.conversation.findFirst({ where: { patientId, organizationId } });
}

/** Append a message, creating the conversation on first contact if one doesn't exist yet. */
export async function sendMessage(params: {
  organizationId: string;
  patientId: string;
  sender: MessageSender;
  senderUserId?: string;
  body: string;
}): Promise<Message> {
  const conversation = await prisma.conversation.upsert({
    where: { patientId: params.patientId },
    // Moves the thread to the top of the inbox.
    update: { updatedAt: new Date() },
    create: { organizationId: params.organizationId, patientId: params.patientId },
  });

  return prisma.message.create({
    data: {
      conversationId: conversation.id,
      sender: params.sender,
      senderUserId: params.senderUserId,
      body: params.body,
    },
  });
}
