import { NotificationPreferencesCard } from "@/components/settings/NotificationPreferencesCard";
import { PasswordCard } from "@/components/settings/PasswordCard";
import { ProfileSettingsCard } from "@/components/settings/ProfileSettingsCard";
import { hasPermission } from "@/lib/auth/permissions";
import type { SessionUser } from "@/lib/auth/session";
import { getNotificationPreferences } from "@/lib/data/account";
import type { UserRole } from "@/generated/prisma/client";

const ROLE_LABEL: Record<UserRole, string> = {
  ADMIN: "Admin",
  DENTIST: "Dentist",
  HYGIENIST: "Hygienist",
  RECEPTIONIST: "Front desk",
  PATIENT: "Patient",
};

/** The settings page of every staff portal: your profile, your password, and what the bell tells you about. */
export async function StaffSettings({ user }: { user: SessionUser }) {
  // Only what this person can see, or a switch would do nothing.
  const alerts = [
    { id: "notif-appts", label: "Visits patients book, move or cancel", show: true },
    { id: "notif-messages", label: "New patient messages", show: hasPermission(user, "messaging.reply") },
    { id: "notif-followups", label: "Patients due for recall", show: hasPermission(user, "patients.view") },
    { id: "notif-billing", label: "Overdue bills and payment problems", show: hasPermission(user, "billing.view") },
  ];
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-text-primary">Settings</h1>
        <p className="text-sm text-text-secondary">Your profile, password and alerts.</p>
      </div>
      <ProfileSettingsCard
        name={user.name}
        email={user.email}
        phone={user.phone ?? ""}
        roleLabel={ROLE_LABEL[user.role]}
        photoUrl={user.avatarUrl}
        presence={user.presence}
      />
      <PasswordCard />
      <NotificationPreferencesCard
        preferences={await getNotificationPreferences(user.id)}
        items={alerts.filter((alert) => alert.show).map(({ id, label }) => ({ id, label }))}
        description="Choose what the bell tells you about."
      />
    </div>
  );
}
