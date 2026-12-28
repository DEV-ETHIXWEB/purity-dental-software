import { NextResponse } from "next/server";
import { requireSession, AuthorizationError } from "@/lib/auth/authorize";
import { hasPermission } from "@/lib/auth/permissions";
import { recordView } from "@/lib/auth/audit-log";
import { getPatientForUser } from "@/lib/data/patients";
import { prisma } from "@/lib/prisma";

/**
 * Streams a patient document's bytes.
 *
 * One route rather than one per portal, because the authorisation rule is
 * the same everywhere and belongs in a single place: staff who may view
 * patients may read any document in their own organisation; a PATIENT may read only documents
 * attached to their own record. The id alone is never enough — every query
 * is scoped by organisation, and the patient branch re-resolves the patient
 * from the session rather than trusting anything in the URL.
 *
 * Route Handlers are directly invocable, so this repeats the check rather
 * than leaning on middleware (see `lib/auth/authorize.ts`).
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ documentId: string }> },
) {
  const { documentId } = await params;

  let session;
  try {
    session = await requireSession();
  } catch (error) {
    const status = error instanceof AuthorizationError && error.code === "FORBIDDEN" ? 403 : 401;
    return NextResponse.json({ error: "Not authorised." }, { status });
  }

  if (session.user.role !== "PATIENT" && !hasPermission(session.user, "patients.view")) {
    return NextResponse.json({ error: "Not authorised." }, { status: 403 });
  }

  const where =
    session.user.role === "PATIENT"
      ? await (async () => {
          const patient = await getPatientForUser(session.user.id);
          // No patient record means nothing of theirs to read.
          return patient
            ? { id: documentId, organizationId: session.user.organizationId, patientId: patient.id }
            : null;
        })()
      : { id: documentId, organizationId: session.user.organizationId };

  if (!where) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const document = await prisma.document.findFirst({
    where: { ...where, removedAt: null },
    select: { id: true, patientId: true, data: true, mimeType: true, fileName: true },
  });
  if (!document) return NextResponse.json({ error: "Not found." }, { status: 404 });

  await recordView(session, {
    action: "document.viewed",
    resourceType: "Document",
    resourceId: document.id,
    metadata: { patientId: document.patientId },
  });

  const body = new Uint8Array(document.data);
  return new NextResponse(body, {
    headers: {
      "Content-Type": document.mimeType,
      "Content-Length": String(body.byteLength),
      // `inline` so an X-ray or PDF opens in the browser tab rather than
      // forcing a download; the filename is still used if the user saves it.
      "Content-Disposition": `inline; filename="${encodeURIComponent(document.fileName)}"`,
      // Patient records must never sit in a shared cache.
      "Cache-Control": "private, no-store",
      // An uploaded file is somebody else's content: never let it run as a page.
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
