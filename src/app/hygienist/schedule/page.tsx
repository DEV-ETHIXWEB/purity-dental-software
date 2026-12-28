import type { Metadata } from "next";
import { ClinicianSchedule } from "@/components/dentist/ClinicianSchedule";
import { requirePageRole } from "@/lib/auth/require-portal";

export const metadata: Metadata = {
  title: "Schedule",
  description: "Your day, the waitlist, and visit history.",
};

export default async function HygienistSchedulePage({ searchParams }: PageProps<"/hygienist/schedule">) {
  const session = await requirePageRole(["HYGIENIST", "ADMIN"]);
  const { day, book } = await searchParams;

  return (
    <ClinicianSchedule
      title="Schedule"
      organizationId={session.user.organizationId}
      providerId={session.user.id}
      basePath="/hygienist"
      day={day}
      book={book}
    />
  );
}
