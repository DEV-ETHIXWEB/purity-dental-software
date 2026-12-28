"use client";

import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { PatientMessageThread } from "@/components/patient/PatientMessageThread";
import { useAutoRefresh } from "@/components/shell/use-auto-refresh";
import { sendPatientMessage } from "@/lib/actions/send-message";
import type { Message } from "@/generated/prisma/client";

export interface PatientMessagesViewProps {
  initialMessages: Message[];
  patientId: string;
  patientFirstName: string;
  /** Front-desk-granted permission to send. History is readable regardless. */
  canSend: boolean;
}

export function PatientMessagesView({
  initialMessages,
  patientId,
  patientFirstName,
  canSend,
}: PatientMessagesViewProps) {
  const router = useRouter();
  // A reply turns up without reloading the page.
  useAutoRefresh(20_000);

  async function handleSend(body: string) {
    const result = await sendPatientMessage(patientId, body);
    if (result.ok) router.refresh();
    // Handed back to the thread so a refusal keeps the draft and says why.
    return result;
  }

  return (
    <Card className="overflow-hidden">
      <div className="h-[calc(100dvh-16rem)] min-h-[24rem]">
        <PatientMessageThread
          messages={initialMessages}
          patientFirstName={patientFirstName}
          onSend={handleSend}
          canSend={canSend}
        />
      </div>
    </Card>
  );
}
