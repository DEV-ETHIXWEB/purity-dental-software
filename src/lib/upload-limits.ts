/**
 * The biggest file anyone can upload. Hosting refuses requests over 4.5 MB, so
 * this stays under it with room for the rest of the form.
 */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const MAX_UPLOAD_LABEL = "4 MB";

export function tooBigMessage(bytes: number): string {
  return `That file is ${(bytes / 1024 / 1024).toFixed(1)} MB. The limit is ${MAX_UPLOAD_LABEL}.`;
}
