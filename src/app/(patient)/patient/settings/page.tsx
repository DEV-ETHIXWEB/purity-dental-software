import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProfileSettingsCard } from "@/components/settings/ProfileSettingsCard";
import { HelpCard } from "@/components/patient/HelpCard";
import { NotificationPreferencesCard } from "@/components/settings/NotificationPreferencesCard";
import { PasswordCard } from "@/components/settings/PasswordCard";
import { requirePageRole } from "@/lib/auth/require-portal";
import { getPracticeDetails } from "@/lib/data/organization";
import { getPatientForUser } from "@/lib/data/patients";
import { patientFullName } from "@/lib/patient-format";
import { getNotificationPreferences } from "@/lib/data/account";
import { formatCalendarDateLong } from "@/lib/datetime";

export const metadata: Metadata = {
  title: "Settings",
  description: "Manage your profile, contact info, and notification preferences.",
};

const notificationOptions = [
  { id: "notif-appts", label: "Appointment reminders" },
  { id: "notif-messages", label: "New messages from your care team" },
  { id: "notif-billing", label: "Billing and payment updates" },
];

export default async function PatientSettingsPage() {
  const session = await requirePageRole(["PATIENT"]);
  const [notificationPreferences, currentPatient, practice] = await Promise.all([
    getNotificationPreferences(session.user.id),
    getPatientForUser(session.user.id),
    getPracticeDetails(session.user.organizationId),
  ]);
  if (!currentPatient) notFound();

  const name = patientFullName(currentPatient);
  const dob = formatCalendarDateLong(currentPatient.dateOfBirth);

  return (
    <div className="flex flex-col gap-6">
      <div className="animate-rise-in stagger-0">
        <h1 className="text-2xl font-semibold text-text-primary">Settings</h1>
        <p className="text-sm text-text-secondary">Your profile, password and how we reach you.</p>
      </div>

      <ProfileSettingsCard
        name={name}
        email={currentPatient.email ?? ""}
        phone={currentPatient.phone ?? ""}
        roleLabel="Patient"
        photoUrl={currentPatient.photoUrl}
        nameLocked
        emailHint="Contact the practice to change your name or email."
        extraReadOnlyField={{ label: "Date of birth", value: dob }}
      />

      <PasswordCard />

      <NotificationPreferencesCard
        preferences={notificationPreferences}
        items={notificationOptions}
        description="Choose what we email you about."
        size="comfortable"
      />

      <HelpCard
        text="Need to change something you can't edit here? Just ask us."
        contact={{ canMessage: currentPatient.canMessageCareTeam, phone: practice?.phone ?? null }}
      />
    </div>
  );
}
