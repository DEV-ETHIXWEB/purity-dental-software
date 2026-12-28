"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, Check, X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/Card";
import { CalendarIconFilled, BillingIconFilled } from "@/components/ui/icons/purity-icons";
import { Badge } from "@/components/ui/Badge";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { useCan } from "@/components/auth/Permissions";
import { Input } from "@/components/ui/Input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/Tabs";
import { ContactDetailsCard } from "@/components/dentist/ContactDetailsCard";
import { MessagingAccessSection } from "@/components/receptionist/MessagingAccessSection";
import { BillingDetailsCard } from "@/components/dentist/BillingDetailsCard";
import { MedicalHistorySection } from "@/components/dentist/MedicalHistorySection";
import { InvoiceStatusBadge } from "@/components/dentist/InvoiceStatusBadge";
import { RecallStatusBadge } from "@/components/dentist/PatientStatusBadge";
import {
  TableContainer,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
} from "@/components/ui/Table";
import { patientFullName, patientAge, SEX_LABEL } from "@/lib/patient-format";
import { formatCentsAsCurrency, invoiceNumber } from "@/lib/billing-format";
import { updatePatientDemographics } from "@/lib/actions/update-patient";
import type { InvoiceRow } from "@/lib/data/billing";
import type { AppointmentWithPatientAndProvider } from "@/lib/data/appointments";
import { STATUS_LABEL, STATUS_TONE } from "@/components/dentist/appointment-status-style";
import { PatientAccessSection } from "@/components/receptionist/PatientAccessSection";
import { displayStatusLabel, isUnresolvedPastVisit } from "@/lib/appointment-status";
import type { PatientLogin } from "@/lib/data/patients";
import type { Patient } from "@/generated/prisma/client";
import { formatCalendarDate, formatClinicDate } from "@/lib/datetime";
import { useClinicTimeZone } from "@/components/shell/ClinicTimeZone";
import { attempt } from "@/lib/attempt";

export interface ReceptionistPatientProfileViewProps {
  patient: Patient;
  login: PatientLogin | null;
  appointments: AppointmentWithPatientAndProvider[];
  invoices: InvoiceRow[];
}

export function ReceptionistPatientProfileView({
  patient,
  login,
  appointments,
  invoices,
}: ReceptionistPatientProfileViewProps) {
  const timeZone = useClinicTimeZone();
  const router = useRouter();
  const name = patientFullName(patient);
  const can = useCan();
  const mayEdit = can("patients.register");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [firstName, setFirstName] = useState(patient.firstName);
  const [lastName, setLastName] = useState(patient.lastName);
  const birthDate = patient.dateOfBirth.toISOString().slice(0, 10);
  const [dateOfBirth, setDateOfBirth] = useState(birthDate);
  const [sex, setSex] = useState<string>(patient.sex);

  function cancelEdit() {
    setFirstName(patient.firstName);
    setLastName(patient.lastName);
    setDateOfBirth(birthDate);
    setSex(patient.sex);
    setError(null);
    setEditing(false);
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    const result = await attempt(updatePatientDemographics(patient.id, {
      firstName,
      lastName,
      dateOfBirth,
      sex,
    }));
    setSaving(false);
    if (result.ok) {
      setEditing(false);
      router.refresh();
    } else {
      setError(result.error ?? "Couldn't save demographics. Please try again.");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 rounded-[var(--radius-xl)] border border-border bg-surface p-5 shadow-card sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-1 items-start gap-4">
          <Avatar name={name} src={patient.photoUrl} size="lg" />
          <div className="flex-1">
            {editing ? (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input label="First name" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
                  <Input label="Last name" value={lastName} onChange={(e) => setLastName(e.target.value)} />
                  <Input
                    label="Date of birth"
                    type="date"
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                  />
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="patient-sex" className="text-sm font-medium text-text-primary">
                      Sex on file
                    </label>
                    <select
                      id="patient-sex"
                      value={sex}
                      onChange={(e) => setSex(e.target.value)}
                      className="h-10 rounded-[var(--radius-md)] border border-border bg-surface px-3 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
                    >
                      {patient.sex === "UNKNOWN" && (
                        <option value="UNKNOWN" disabled>
                          Select…
                        </option>
                      )}
                      <option value="FEMALE">Female</option>
                      <option value="MALE">Male</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </div>
                </div>
                {error && (
                  <p role="alert" className="text-sm text-error-text">
                    {error}
                  </p>
                )}
              </div>
            ) : (
              <>
                <h1 className="text-xl font-semibold text-text-primary">{name}</h1>
                <p className="text-sm text-text-secondary">
                  {formatCalendarDate(patient.dateOfBirth)}{" "}
                  ({patientAge(patient)} yrs) ·{" "}
                  {SEX_LABEL[patient.sex]}
                </p>
              </>
            )}
            <div className="mt-2">
              <RecallStatusBadge status={patient.recallStatus} />
            </div>
          </div>
        </div>
        {!editing ? (
          mayEdit && (
            <Button variant="ghost" size="sm" onClick={() => setEditing(true)} aria-label="Edit demographics">
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Edit
            </Button>
          )
        ) : (
          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleSave}
              disabled={saving}
              aria-label="Save demographics"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={cancelEdit}
              disabled={saving}
              aria-label="Cancel editing demographics"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[18rem_minmax(0,1fr)] xl:grid-cols-3">
        <div className="xl:col-span-1">
          <Card className="divide-y divide-border">
            <ContactDetailsCard patient={patient} canEdit />
            <section className="p-4">
              <MedicalHistorySection patient={patient} />
            </section>
            <PatientAccessSection
              patientId={patient.id}
              patientFirstName={patient.firstName}
              contactEmail={patient.email}
              login={login}
            />
            <MessagingAccessSection
              patientId={patient.id}
              patientFirstName={patient.firstName}
              allowed={patient.canMessageCareTeam}
            />
          </Card>
        </div>

        <div className="xl:col-span-2">
          <Card>
            <CardContent>
              <Tabs defaultValue="overview">
                <TabsList>
                  <TabsTrigger value="overview">Overview</TabsTrigger>
                  <TabsTrigger value="appointments">Appointments</TabsTrigger>
                  <TabsTrigger value="billing">Billing</TabsTrigger>
                </TabsList>

                <TabsContent value="overview">
                  <BillingDetailsCard patient={patient} canEdit />
                </TabsContent>

                <TabsContent value="appointments">
                  {appointments.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius-lg)] border border-dashed border-border-strong py-12 text-center">
                      <CalendarIconFilled className="h-8 w-8" aria-hidden="true" />
                      <p className="text-sm font-medium text-text-primary">No appointment history</p>
                      <p className="max-w-xs text-xs text-text-secondary">
                        {name}&apos;s visits will appear here once appointments are booked.
                      </p>
                    </div>
                  ) : (
                    <TableContainer>
                      <Table>
                        <TableHead>
                          <TableRow>
                            <TableHeaderCell>Date</TableHeaderCell>
                            <TableHeaderCell>Provider</TableHeaderCell>
                            <TableHeaderCell>Procedure</TableHeaderCell>
                            <TableHeaderCell>Status</TableHeaderCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {appointments.map((appt) => (
                            <TableRow key={appt.id}>
                              <TableCell className="text-text-secondary">
                                {formatClinicDate(appt.startTime, timeZone)}
                              </TableCell>
                              <TableCell className="text-text-primary">{appt.provider.name}</TableCell>
                              <TableCell className="text-text-primary">{appt.procedureType}</TableCell>
                              <TableCell>
                                <Badge tone={isUnresolvedPastVisit(appt) ? "warning" : STATUS_TONE[appt.status]}>
                                  {displayStatusLabel(appt, STATUS_LABEL)}
                                </Badge>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  )}
                </TabsContent>

                <TabsContent value="billing">
                  {invoices.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius-lg)] border border-dashed border-border-strong py-12 text-center">
                      <BillingIconFilled className="h-8 w-8" aria-hidden="true" />
                      <p className="text-sm font-medium text-text-primary">No invoices on file</p>
                      <p className="max-w-xs text-xs text-text-secondary">
                        Invoices for {name} will appear here once they&apos;re billed.
                      </p>
                    </div>
                  ) : (
                    <TableContainer>
                      <Table>
                        <TableHead>
                          <TableRow>
                            <TableHeaderCell>Invoice</TableHeaderCell>
                            <TableHeaderCell>Date</TableHeaderCell>
                            <TableHeaderCell>Amount</TableHeaderCell>
                            <TableHeaderCell>Status</TableHeaderCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {invoices.map((invoice) => (
                            <TableRow key={invoice.id}>
                              <TableCell className="font-medium text-text-primary">
                                {can("billing.view") ? (
                                  <Link
                                    href={`/receptionist/billing/invoices/${invoice.id}`}
                                    className="touch-link rounded-[var(--radius-sm)] text-[var(--color-brand-blue-text)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
                                  >
                                    {invoiceNumber(invoice)}
                                  </Link>
                                ) : (
                                  invoiceNumber(invoice)
                                )}
                              </TableCell>
                              <TableCell className="text-text-secondary">
                                {formatClinicDate(invoice.issuedAt, timeZone)}
                              </TableCell>
                              <TableCell className="font-medium text-text-primary">
                                {formatCentsAsCurrency(invoice.totalCents)}
                              </TableCell>
                              <TableCell>
                                <InvoiceStatusBadge status={invoice.status} />
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  )}
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
