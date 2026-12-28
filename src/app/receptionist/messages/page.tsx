import type { Metadata } from "next";
import { StaffInbox } from "@/components/messages/StaffInbox";

export const metadata: Metadata = {
  title: "Messages",
  description: "Read and answer patient messages.",
};

export default async function ReceptionistMessagesPage({ searchParams }: PageProps<"/receptionist/messages">) {
  return <StaffInbox role="RECEPTIONIST" thread={(await searchParams).thread} />;
}
