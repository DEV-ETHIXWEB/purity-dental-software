/** How long before the automatic sign-out the "still there?" question appears. */
export const IDLE_WARNING_MS = 60_000;

export type IdleState = "active" | "warning" | "ended";

/** Where someone stands, `idleMs` after they last did anything. */
export function idleState(idleMs: number, idleMinutes: number): IdleState {
  const limit = idleMinutes * 60_000;
  if (idleMs >= limit) return "ended";
  return idleMs >= limit - IDLE_WARNING_MS ? "warning" : "active";
}
