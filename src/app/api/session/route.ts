import { destroySession, getCurrentSession } from "@/lib/auth/session";

/**
 * Used by the automatic sign-out (`components/shell/IdleGuard.tsx`). The
 * session cookie is SameSite=Lax, so other sites can't call either of these.
 */

/** Keeps the session alive while someone works on one page. 401 once it's over. */
export async function POST() {
  // Looking the session up is what records the activity.
  return new Response(null, { status: (await getCurrentSession()) ? 204 : 401 });
}

/** Ends the session. */
export async function DELETE() {
  await destroySession();
  return new Response(null, { status: 204 });
}
