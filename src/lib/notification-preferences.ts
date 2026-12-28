/**
 * The Settings page's notification switches, as stored on `User`.
 *
 * Only switches someone has touched are saved, so a missing one is on.
 */

export type NotificationPreferences = Record<string, boolean>;

/** Reads the stored JSON, dropping anything that isn't a switch. */
export function parsePreferences(stored: unknown): NotificationPreferences {
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return {};
  return Object.fromEntries(
    Object.entries(stored).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"),
  );
}

export function preferenceIsOn(stored: unknown, id: string): boolean {
  return parsePreferences(stored)[id] ?? true;
}
