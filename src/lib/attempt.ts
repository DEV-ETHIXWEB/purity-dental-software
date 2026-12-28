/**
 * Runs a server action so that a dropped connection comes back as an ordinary
 * failed result. Called on its own, an action throws when the network fails,
 * which would leave a form stuck on "Saving…" with no message.
 */
export async function attempt<T extends { ok: boolean; error?: string }>(action: Promise<T>): Promise<T> {
  try {
    return await action;
  } catch {
    return { ok: false, error: "That didn't go through. Check your connection and try again." } as T;
  }
}
