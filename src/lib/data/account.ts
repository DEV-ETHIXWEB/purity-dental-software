import "server-only";
import { prisma } from "@/lib/prisma";
import { parsePreferences, type NotificationPreferences } from "@/lib/notification-preferences";

/** The signed-in account's saved notification switches. */
export async function getNotificationPreferences(userId: string): Promise<NotificationPreferences> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { notificationPreferences: true },
  });
  return parsePreferences(user?.notificationPreferences);
}
