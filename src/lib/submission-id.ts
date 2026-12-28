/**
 * One id per form submission, so the server can recognise the same
 * submission arriving twice. `getRandomValues` rather than `randomUUID`,
 * which browsers only offer on HTTPS and localhost.
 */
export function newSubmissionId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function isSubmissionId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{32}$/.test(value);
}
