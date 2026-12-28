"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AppointmentCard } from "@/components/patient/AppointmentCard";
import { BookAppointmentFlow, type BookAppointmentFlowProps } from "@/components/patient/BookAppointmentFlow";
import { CancelAppointmentModal } from "@/components/patient/CancelAppointmentModal";
import { EmptyState } from "@/components/patient/EmptyState";
import { RescheduleAppointmentModal } from "@/components/patient/RescheduleAppointmentModal";
import { Button } from "@/components/ui/Button";
import { CalendarIconFilled } from "@/components/ui/icons/purity-icons";
import { HistoryIcon } from "@/components/ui/icons/purity-raster-icons";
import { isClosedVisit } from "@/lib/appointment-status";
import type { PatientVisit } from "@/lib/data/appointments";

export interface PatientAppointmentsViewProps extends Omit<BookAppointmentFlowProps, "onBooked"> {
  upcoming: PatientVisit[];
  past: PatientVisit[];
}

const PAST_SHOWN = 5;

export function PatientAppointmentsView({ upcoming, past, ...booking }: PatientAppointmentsViewProps) {
  const router = useRouter();
  const [moving, setMoving] = useState<PatientVisit | null>(null);
  const [cancelling, setCancelling] = useState<PatientVisit | null>(null);
  const [showAll, setShowAll] = useState(false);

  return (
    <div className="flex flex-col gap-8">
      {booking.providers.length > 0 && <BookAppointmentFlow {...booking} onBooked={() => router.refresh()} />}

      <section aria-labelledby="upcoming-heading" className="flex flex-col gap-3">
        <h2 id="upcoming-heading" className="text-lg font-semibold text-text-primary">
          Your upcoming visits
        </h2>
        {upcoming.length > 0 ? (
          <ul className="flex flex-col gap-3">
            {upcoming.map((visit) => (
              <li key={visit.id}>
                <AppointmentCard
                  visit={visit}
                  action={
                    // Once they've arrived, the visit is in the practice's hands.
                    visit.status === "SCHEDULED" || visit.status === "CONFIRMED" ? (
                      <>
                        <Button variant="outline" size="sm" onClick={() => setMoving(visit)}>
                          Move
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setCancelling(visit)}>
                          Cancel
                        </Button>
                      </>
                    ) : undefined
                  }
                />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={CalendarIconFilled}
            title="No upcoming visits"
            description="When you book a visit, it will show up here."
          />
        )}
      </section>

      <section aria-labelledby="past-heading" className="flex flex-col gap-3">
        <h2 id="past-heading" className="text-lg font-semibold text-text-primary">
          Past visits
        </h2>
        {past.length > 0 ? (
          <>
            <ul className="flex flex-col gap-3">
              {(showAll ? past : past.slice(0, PAST_SHOWN)).map((visit) => (
                <li key={visit.id}>
                  <AppointmentCard visit={visit} showStatus={isClosedVisit(visit.status)} />
                </li>
              ))}
            </ul>
            {past.length > PAST_SHOWN && !showAll && (
              <Button variant="outline" size="sm" className="self-start" onClick={() => setShowAll(true)}>
                Show all {past.length}
              </Button>
            )}
          </>
        ) : (
          <EmptyState
            icon={HistoryIcon}
            title="No past visits yet"
            description="Your history starts after your first visit."
          />
        )}
      </section>

      <RescheduleAppointmentModal
        visit={moving}
        onClose={() => setMoving(null)}
        onMoved={() => {
          setMoving(null);
          router.refresh();
        }}
      />
      <CancelAppointmentModal
        visit={cancelling}
        onClose={() => setCancelling(null)}
        onCancelled={() => {
          setCancelling(null);
          router.refresh();
        }}
      />
    </div>
  );
}
