import type { Metadata } from "next";
import { StaffSettings } from "@/components/settings/StaffSettings";
import { requirePageRole } from "@/lib/auth/require-portal";

export const metadata: Metadata = {
  title: "Settings",
  description: "Your profile, password and alerts.",
};

export default async function SettingsPage() {
  const { user } = await requirePageRole(["RECEPTIONIST", "ADMIN"]);
  return <StaffSettings user={user} />;
}
