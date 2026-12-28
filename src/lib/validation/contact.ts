/**
 * Checks for the contact details staff type in. Plain functions so forms can
 * use the same rule the server enforces.
 */

export function isEmail(value: string): boolean {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}

/**
 * A number someone could actually be called on: 7 to 15 digits, with the usual
 * punctuation and an optional extension.
 */
export function isPhone(value: string): boolean {
  const [main, extension] = value.toLowerCase().split(/\s*(?:ext\.?|x)\s*/);
  if (extension !== undefined && !/^\d{1,6}$/.test(extension)) return false;
  if (!/^\+?[\d\s().-]+$/.test(main)) return false;
  const digits = main.replace(/\D/g, "").length;
  return digits >= 7 && digits <= 15;
}

/** A link that dials a number, with any extension after a pause. Null when there is no number to call. */
export function telHref(phone: string | null | undefined): string | null {
  if (!phone || !isPhone(phone)) return null;
  const [main, extension] = phone.toLowerCase().split(/\s*(?:ext\.?|x)\s*/);
  return `tel:${main.replace(/[^\d+]/g, "")}${extension ? `,${extension}` : ""}`;
}
