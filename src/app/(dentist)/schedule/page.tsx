import type { Metadata } from "next";
import { ClinicianSchedule } from "@/components/dentist/ClinicianSchedule";
import { requirePageRole } from "@/lib/auth/require-portal";

export const metadata: Metadata = {
  title: "My Schedule",
  description: "Your day, the waitlist, and visit history.",
};

export default async function SchedulePage({ searchParams }: PageProps<"/schedule">) {
  const session = await requirePageRole(["DENTIST", "ADMIN"]);
  const { day, book } = await searchParams;

  return (
    <ClinicianSchedule
      title="My Schedule"
      organizationId={session.user.organizationId}
      providerId={session.user.id}
      day={day}
      book={book}
    />
  );
}
