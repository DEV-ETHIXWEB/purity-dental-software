import type { Metadata } from "next";
import { StaffInbox } from "@/components/messages/StaffInbox";

export const metadata: Metadata = {
  title: "Messages",
  description: "Read and answer patient messages.",
};

export default async function HygienistMessagesPage({ searchParams }: PageProps<"/hygienist/messages">) {
  return <StaffInbox role="HYGIENIST" thread={(await searchParams).thread} />;
}
