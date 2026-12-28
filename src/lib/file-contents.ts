/**
 * Whether a file really is what its label says. The browser names the type from
 * the file's ending, so a renamed or damaged file would be saved, and only be
 * found out when someone needs to open it.
 */
export function contentsMatch(bytes: Uint8Array, mimeType: string): boolean {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  switch (mimeType) {
    case "image/png":
      return text(0, 8) === "\x89PNG\r\n\x1a\n";
    case "image/jpeg":
      return text(0, 3) === "\xff\xd8\xff";
    case "image/webp":
      return text(0, 4) === "RIFF" && text(8, 12) === "WEBP";
    case "application/pdf":
      // Some scanners write a few bytes before it.
      return text(0, 1024).includes("%PDF-");
    default:
      return false;
  }
}

export const DAMAGED_FILE = "That file is damaged, or isn't the type its name says. Try saving it again.";
