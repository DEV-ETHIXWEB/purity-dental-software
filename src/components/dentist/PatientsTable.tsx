import Link from "next/link";
import {
  TableContainer,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
} from "@/components/ui/Table";
import { Avatar } from "@/components/ui/Avatar";
import { ListSearch } from "@/components/ui/ListSearch";
import { Pager, StatusChips } from "@/components/ui/ListFilters";
import { PatientStatusBadge, PATIENT_STATUS_LABEL } from "@/components/dentist/PatientStatusBadge";
import { PatientStatusMenu } from "@/components/dentist/PatientStatusMenu";
import type { AssignedProvider, PatientPage } from "@/lib/data/patients";
import { patientFullName, patientAge, SEX_LABEL } from "@/lib/patient-format";
import { formatCalendarDate, formatClinicDate, formatClinicDateShort } from "@/lib/datetime";

export interface PatientsTableProps {
  list: PatientPage;
  /** Portal route prefix for patient profile links (e.g. "/hygienist"). Defaults to the Dentist portal's root. */
  basePath?: string;
  /**
   * Who each patient is currently under, keyed by patient id. Pass it to add
   * an "Assigned to" column: the front desk needs to know whose chair a
   * patient belongs in.
   */
  providers?: Map<string, AssignedProvider>;
  timeZone: string;
}

/** The patients list. Searching, filtering and paging happen on the server, through the address. */
export function PatientsTable({ list, basePath = "", providers, timeZone }: PatientsTableProps) {
  const { patients, counts, query, status, page, pageCount } = list;
  const kind = status === "ALL" ? "" : `${PATIENT_STATUS_LABEL[status].toLowerCase()} `;

  return (
    <div className="flex flex-col gap-4">
      <ListSearch
        label="Search patients"
        placeholder="Search by name, email, or phone…"
        query={query}
        resultText={`${counts[status]} ${counts[status] === 1 ? "patient" : "patients"} found`}
      />

      {/* Active first, so archiving someone really takes them out of the
          everyday view. Each filter shows its count, so nobody wonders
          whether a missing patient was deleted. */}
      <StatusChips
        label="Filter patients by status"
        current={status}
        options={(["ACTIVE", "COMPLETED", "INACTIVE", "ALL"] as const).map((value) => ({
          value,
          label: value === "ALL" ? "All" : PATIENT_STATUS_LABEL[value],
          count: counts[value],
        }))}
      />

      {/* Desktop / tablet: table. Mobile: stacked cards (same data, no horizontal scroll needed for a short row). */}
      <TableContainer className="hidden sm:block">
        <Table className="min-w-[720px]">
          <TableHead>
            <TableRow>
              <TableHeaderCell>Patient</TableHeaderCell>
              <TableHeaderCell>Date of birth</TableHeaderCell>
              <TableHeaderCell>Last Visit</TableHeaderCell>
              <TableHeaderCell>Next Visit</TableHeaderCell>
              {providers && <TableHeaderCell>Assigned to</TableHeaderCell>}
              <TableHeaderCell>Status</TableHeaderCell>
              <TableHeaderCell>
                <span className="sr-only">Actions</span>
              </TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {patients.map((p) => (
              <TableRow key={p.id}>
                <TableCell>
                  <Link
                    href={`${basePath}/patients/${p.id}`}
                    className="group/name flex items-center gap-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)] rounded-[var(--radius-sm)]"
                  >
                    <Avatar
                      name={patientFullName(p)}
                      src={p.photoUrl}
                      size="sm"
                      className="transition-transform duration-200 ease-out group-hover/name:-translate-y-0.5 motion-reduce:group-hover/name:translate-y-0"
                    />
                    {/* Lifts a couple of pixels on hover — the row already
                        tints, so the name needs a lighter touch than a
                        second background change. */}
                    <span className="font-medium text-text-primary transition-all duration-200 ease-out group-hover/name:-translate-y-0.5 group-hover/name:text-[var(--color-brand-blue-text)] motion-reduce:group-hover/name:translate-y-0">
                      {patientFullName(p)}
                    </span>
                  </Link>
                </TableCell>
                <TableCell className="text-text-secondary">
                  <span className="block text-text-primary">{formatCalendarDate(new Date(p.dateOfBirth))}</span>
                  <span className="text-xs">
                    {patientAge(p)} yrs · {SEX_LABEL[p.sex]}
                  </span>
                </TableCell>
                <TableCell className="text-text-secondary">
                  {p.lastCleaningAt
                    ? formatClinicDate(new Date(p.lastCleaningAt), timeZone)
                    : "—"}
                </TableCell>
                <TableCell className="text-text-secondary">
                  {p.nextApptAt
                    ? formatClinicDate(new Date(p.nextApptAt), timeZone)
                    : "Not scheduled"}
                </TableCell>
                {providers && (
                  <TableCell className="text-text-secondary">
                    {providers.get(p.id) ? (
                      <span className="flex flex-col">
                        <span className="text-text-primary">{providers.get(p.id)!.name}</span>
                        <span className="text-xs capitalize">
                          {providers.get(p.id)!.role.toLowerCase()}
                        </span>
                      </span>
                    ) : (
                      "Unassigned"
                    )}
                  </TableCell>
                )}
                <TableCell>
                  <PatientStatusBadge status={p.status} />
                </TableCell>
                <TableCell className="w-10">
                  <PatientStatusMenu
                    patientId={p.id}
                    patientName={patientFullName(p)}
                    status={p.status}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <ul className="flex flex-col gap-3 sm:hidden">
        {patients.map((p) => (
          <li
            key={p.id}
            className="flex items-start gap-3 rounded-[var(--radius-xl)] border border-border bg-surface p-4 shadow-card"
          >
            {/* The badge sits under the meta line rather than beside it:
                on a 375px screen a name, a badge and a menu button competing
                for one row left the name truncated to a single letter. */}
            <Link
              href={`${basePath}/patients/${p.id}`}
              className="flex min-w-0 flex-1 items-start gap-3 rounded-[var(--radius-sm)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
            >
              <Avatar name={patientFullName(p)} src={p.photoUrl} />
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-text-primary [overflow-wrap:anywhere]">
                  {patientFullName(p)}
                </span>
                <span className="block text-xs text-text-secondary">
                  Born {formatCalendarDate(new Date(p.dateOfBirth))} · {patientAge(p)} yrs
                </span>
                <span className="block text-xs text-text-secondary">
                  Next visit: {p.nextApptAt ? formatClinicDateShort(new Date(p.nextApptAt), timeZone) : "Not scheduled"}
                </span>
                {providers && (
                  <span className="block truncate text-xs text-text-secondary">
                    {providers.get(p.id)?.name ?? "Unassigned"}
                  </span>
                )}
                <span className="mt-1.5 block">
                  <PatientStatusBadge status={p.status} />
                </span>
              </span>
            </Link>
            <PatientStatusMenu
              patientId={p.id}
              patientName={patientFullName(p)}
              status={p.status}
            />
          </li>
        ))}
      </ul>

      {patients.length === 0 && (
        <p className="py-8 text-center text-sm text-text-secondary">
          {query ? `No ${kind}patients match "${query}".` : `No ${kind}patients yet.`}
        </p>
      )}

      <Pager page={page} pageCount={pageCount} />
    </div>
  );
}
