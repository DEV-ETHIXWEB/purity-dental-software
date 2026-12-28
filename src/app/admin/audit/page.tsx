import type { Metadata } from "next";
import Link from "next/link";
import { AuditFilters } from "@/components/admin/AuditFilters";
import { Avatar } from "@/components/ui/Avatar";
import { Card, CardContent } from "@/components/ui/Card";
import { Pager } from "@/components/ui/ListFilters";
import { describeAuditAction } from "@/lib/audit-format";
import { requirePagePermission } from "@/lib/auth/require-portal";
import { auditActors, findAuditEntries } from "@/lib/data/audit";
import { clinicTimeZone } from "@/lib/data/organization";
import { formatClinicDateTime } from "@/lib/datetime";

export const metadata: Metadata = {
  title: "Activity",
  description: "Who opened or changed a record, and when.",
};

export default async function AdminAuditPage({ searchParams }: PageProps<"/admin/audit">) {
  const { user } = await requirePagePermission("audit.view", ["ADMIN"]);
  const timeZone = await clinicTimeZone(user.organizationId);
  const [{ entries, total, page, pageCount, filters }, actors] = await Promise.all([
    findAuditEntries(user.organizationId, timeZone, await searchParams),
    auditActors(user.organizationId),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-text-primary">Activity</h1>
        <p className="text-sm text-text-secondary">
          Who opened or changed a record, and when. {total.toLocaleString("en-US")}{" "}
          {total === 1 ? "entry" : "entries"}
          {Object.values(filters).some(Boolean) ? " found." : "."}
        </p>
      </div>

      {/* A new key puts the address's filters back in the boxes after Back or Clear. */}
      <AuditFilters key={JSON.stringify(filters)} actors={actors} filters={filters} />

      <Card>
        <CardContent className="p-0">
          {entries.length === 0 ? (
            <p className="p-8 text-center text-sm text-text-secondary">
              Nothing matches. Try a different name, person or date.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {entries.map((entry) => (
                <li key={entry.id} className="flex items-start gap-3 p-4">
                  <Avatar name={entry.actorName ?? "System"} size="sm" className="mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-text-primary">
                      <span className="font-medium">{entry.actorName ?? "System"}</span>{" "}
                      <span className="text-text-secondary">{describeAuditAction(entry.action)}</span>
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-text-secondary">
                      {entry.subject &&
                        entry.subject.label !== entry.actorName &&
                        (entry.subject.href ? (
                          <Link
                            href={entry.subject.href}
                            className="touch-link rounded-[var(--radius-sm)] text-[var(--color-brand-blue-text)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
                          >
                            {entry.subject.label}
                          </Link>
                        ) : (
                          <span>{entry.subject.label}</span>
                        ))}
                      <span>{formatClinicDateTime(entry.createdAt, timeZone)}</span>
                    </p>
                    {entry.details && (
                      <details className="mt-1 text-xs text-text-secondary">
                        <summary className="w-fit cursor-pointer rounded-[var(--radius-sm)] py-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]">
                          Details
                        </summary>
                        <pre className="mt-1 overflow-x-auto rounded-[var(--radius-sm)] bg-surface-sunken px-2 py-1.5">
                          {entry.details}
                        </pre>
                      </details>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <Pager page={page} pageCount={pageCount} />
    </div>
  );
}
