import type { Metadata } from "next";
import { StaffInbox } from "@/components/messages/StaffInbox";

export const metadata: Metadata = {
  title: "Messages",
  description: "Read and answer patient messages.",
};

export default async function DentistMessagesPage({ searchParams }: PageProps<"/messages">) {
  return <StaffInbox role="DENTIST" thread={(await searchParams).thread} />;
}
