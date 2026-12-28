/**
 * The three medical lists on a patient record — allergies and alerts, medical
 * conditions, current medicines — shared by the registration form, the edit
 * window and the server actions behind both.
 *
 * Edited as plain text, one entry per line. Not split on commas: "Lisinopril
 * 10mg, once daily" is one medicine.
 */

export const MAX_ENTRIES = 30;
export const MAX_ENTRY_LENGTH = 120;

/** Trims, drops blanks, and drops repeats regardless of case. */
export function parseEntries(text: string): string[] {
  const seen = new Set<string>();
  const entries: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const entry = line.replace(/\s+/g, " ").trim();
    const key = entry.toLowerCase();
    if (!entry || seen.has(key)) continue;
    seen.add(key);
    entries.push(entry);
  }
  return entries;
}

/** A message when the list is unreasonable to store, else `null`. */
export function entriesError(entries: readonly string[]): string | null {
  if (entries.length > MAX_ENTRIES) return `Keep this to ${MAX_ENTRIES} lines or fewer.`;
  if (entries.some((e) => e.length > MAX_ENTRY_LENGTH)) {
    return `Keep each line under ${MAX_ENTRY_LENGTH} characters.`;
  }
  return null;
}

/**
 * What an allergy list means. "none" and "unknown" look the same in the
 * database apart from `medicalReviewedAt`, and must never look the same on
 * screen: one is an answer, the other is a question nobody has asked.
 */
export function allergyStatus(patient: {
  medicalAlerts: readonly string[];
  medicalReviewedAt: Date | null;
}): "alerts" | "none" | "unknown" {
  if (patient.medicalAlerts.length > 0) return "alerts";
  return patient.medicalReviewedAt ? "none" : "unknown";
}
