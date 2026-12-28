"use client";

import { useState } from "react";
import { Card, CardContent } from "@/components/ui/Card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { Button } from "@/components/ui/Button";
import { BoardNotice } from "@/components/dentist/BoardNotice";
import { DayNav } from "@/components/dentist/DayNav";
import { MoveVisitModal } from "@/components/dentist/MoveVisitModal";
import { NeedsAttentionPanel } from "@/components/dentist/NeedsAttentionPanel";
import { NewAppointmentModal } from "@/components/dentist/NewAppointmentModal";
import { ScheduleCalendarView } from "@/components/dentist/ScheduleCalendarView";
import { ScheduleDayView } from "@/components/dentist/ScheduleDayView";
import { ScheduleWaitlistSidebar } from "@/components/dentist/ScheduleWaitlistSidebar";
import { useScheduleBoard } from "@/components/dentist/use-schedule-board";
import { useClinicTimeZone } from "@/components/shell/ClinicTimeZone";
import { useCan } from "@/components/auth/Permissions";
import { bookFromWaitlist } from "@/lib/actions/book-from-waitlist";
import { clinicHour, formatClinicDayLong } from "@/lib/datetime";
import { patientFullName } from "@/lib/patient-format";
import { boardHours, toTimeField, type PracticeHours } from "@/lib/practice-hours";
import type { AppointmentWithPatient } from "@/lib/data/appointments";
import type { WaitlistEntryWithPatient } from "@/lib/data/waitlist";
import type { Provider } from "@/lib/provider";

export interface ScheduleBoardProps {
  /** The practice day on screen, as "YYYY-MM-DD". */
  dayKey: string;
  todayKey: string;
  /** That day's appointments, for the Day tab. */
  appointments: AppointmentWithPatient[];
  /** Everything from now forward, for the Upcoming calendar. */
  upcomingAppointments: AppointmentWithPatient[];
  /** Everything before now, for the Past calendar. */
  pastAppointments: AppointmentWithPatient[];
  waitlist: WaitlistEntryWithPatient[];
  hours: Pick<PracticeHours, "openMinutes" | "closeMinutes">;
  /** Clinicians bookable from this portal: the signed-in one, or none for an admin looking in. */
  providers: Provider[];
  /** Portal route prefix for patient profile links (e.g. "/hygienist"). */
  basePath?: string;
  /** Past visits still in an open status, for the "Needs attention" queue. */
  unresolvedPast: AppointmentWithPatient[];
  /** Opens the booking window straight away (the top bar's "New Appointment" lands here with `?book=1`). */
  openBookingOnMount?: boolean;
}

export function ScheduleBoard({
  dayKey,
  todayKey,
  appointments,
  upcomingAppointments,
  pastAppointments,
  waitlist,
  hours,
  providers,
  basePath = "",
  unresolvedPast,
  openBookingOnMount = false,
}: ScheduleBoardProps) {
  const timeZone = useClinicTimeZone();
  /*
   * Booking, moving and dragging are all `schedule.manage`. Without it the
   * board stays readable, minus every way to change it. An admin looking in
   * has no diary of their own to book into.
   */
  const mayBook = useCan()("schedule.manage") && providers.length > 0;
  const board = useScheduleBoard({ dayKey, timeZone, bookingRequested: openBookingOnMount && mayBook });
  const [waiting, setWaiting] = useState<WaitlistEntryWithPatient | null>(null);

  /** The first hour with nothing in it, from now on. */
  function nextOpenTime(): string {
    const taken = new Set(appointments.map((a) => clinicHour(a.startTime, timeZone)));
    const currentHour = clinicHour(new Date(), timeZone);
    const open = boardHours(hours, []).find((h) => !taken.has(h) && (dayKey !== todayKey || h > currentHour));
    return toTimeField(open === undefined ? hours.openMinutes : Math.max(open * 60, hours.openMinutes));
  }

  function dropFromWaitlist(waitlistEntryId: string, hour: number) {
    const entry = waitlist.find((w) => w.id === waitlistEntryId);
    if (!entry || !providers[0]) return;
    void board.run(
      () =>
        bookFromWaitlist({
          waitlistEntryId,
          providerId: providers[0].id,
          startTime: board.instantForHour(hour).toISOString(),
        }),
      `${patientFullName(entry.patient)} booked in.`,
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <NeedsAttentionPanel appointments={unresolvedPast} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_16rem] xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2">
          <Card>
            <CardContent>
              <Tabs defaultValue="day">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <TabsList>
                    <TabsTrigger value="day">Day</TabsTrigger>
                    <TabsTrigger value="upcoming">Upcoming</TabsTrigger>
                    <TabsTrigger value="past">Past</TabsTrigger>
                  </TabsList>
                  {mayBook && (
                    <Button size="sm" className="md:hidden" onClick={board.openBooking}>
                      New appointment
                    </Button>
                  )}
                </div>

                <TabsContent value="day">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-base font-semibold text-text-primary">
                      {formatClinicDayLong(board.instantForHour(12), timeZone)}
                    </h2>
                    <DayNav dayKey={dayKey} todayKey={todayKey} />
                  </div>
                  <ScheduleDayView
                    dayKey={dayKey}
                    appointments={appointments}
                    timeZone={timeZone}
                    hours={hours}
                    basePath={basePath}
                    onDropWaitlist={mayBook ? dropFromWaitlist : undefined}
                    onMoveAppointment={mayBook ? board.moveToHour : undefined}
                    onMove={board.setMoving}
                    onResult={board.setNotice}
                    busy={board.busy}
                  />
                </TabsContent>

                <TabsContent value="upcoming">
                  <ScheduleCalendarView appointments={upcomingAppointments} mode="upcoming" basePath={basePath} />
                </TabsContent>

                <TabsContent value="past">
                  <ScheduleCalendarView appointments={pastAppointments} mode="past" basePath={basePath} />
                </TabsContent>
              </Tabs>

              {/* Outside the tabs: the waitlist stays on screen whichever one is open. */}
              <BoardNotice notice={board.notice} />
            </CardContent>
          </Card>
        </div>

        <div className="xl:col-span-1">
          <Card>
            <CardContent>
              <ScheduleWaitlistSidebar
                entries={waitlist}
                busy={board.busy}
                onBook={
                  mayBook
                    ? (entry) => {
                        setWaiting(entry);
                        board.openBooking();
                      }
                    : undefined
                }
              />
              {mayBook && waitlist.length > 0 && (
                <p className="mt-4 text-xs text-text-secondary">
                  Drag a patient onto an open hour, or press Book to choose a time.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <NewAppointmentModal
        open={board.bookingOpen}
        onClose={() => {
          setWaiting(null);
          board.closeBooking();
        }}
        onBooked={(text) => board.setNotice({ text, tone: "success" })}
        providers={providers}
        defaultDate={dayKey < todayKey ? todayKey : dayKey}
        defaultTime={nextOpenTime()}
        waiting={waiting}
      />
      {board.moving && (
        <MoveVisitModal
          key={board.moving.id}
          appointment={board.moving}
          providers={providers}
          onClose={() => board.setMoving(null)}
          onMoved={(text) => {
            board.setMoving(null);
            board.setNotice({ text, tone: "success" });
          }}
        />
      )}
    </div>
  );
}
