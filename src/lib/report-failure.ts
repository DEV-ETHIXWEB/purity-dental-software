/**
 * Writes a failure to the server log, so whoever runs the app can find out why
 * someone was told "please try again".
 *
 * The log is not a medical record, so nothing about a person goes in it. A
 * database error's own message can quote what was being saved, and a mail
 * server's can quote the address, so for those only the kind is written.
 */
export function reportFailure(what: string, error: unknown): void {
  // Someone tried something they may not do. That is the app working.
  if (error instanceof Error && error.name === "AuthorizationError") return;
  console.error(`${what} failed: ${describeFailure(error)}`);
}

export function describeFailure(error: unknown): string {
  if (!(error instanceof Error)) return "unknown error";
  const { code, meta, responseCode } = error as Error & {
    code?: unknown;
    meta?: { modelName?: unknown };
    /** The mail server's answer, such as 550. */
    responseCode?: number;
  };
  const mayQuote =
    error.name.startsWith("Prisma") || error.name === "DriverAdapterError" || responseCode !== undefined;
  const parts = [error.name, code, responseCode?.toString(), meta?.modelName, mayQuote ? undefined : error.message];
  return parts.filter((part) => typeof part === "string" && part).join(" ");
}
