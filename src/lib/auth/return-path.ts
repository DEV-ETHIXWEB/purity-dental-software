/**
 * The page someone was heading for before they had to sign in, if it is safe
 * to send them there. It comes from the address bar, so anything that could
 * lead off this site is dropped. Each page still checks who may see it.
 */
export function safeReturnPath(value: unknown): string | null {
  if (typeof value !== "string" || !/^\/[a-z]/i.test(value) || value.length > 500) return null;
  const url = new URL(value, "https://purity.invalid");
  if (url.origin !== "https://purity.invalid") return null;
  if (/^\/(login|api|forgot-password|reset-password)(\/|$)/.test(url.pathname)) return null;
  return url.pathname + url.search;
}
