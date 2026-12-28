/**
 * Stops the sample-data scripts anywhere but a database on this computer.
 *
 * Their logins all share one password that is written in the code, so on a
 * hosted database they would let anyone in.
 */
export function assertLocalDatabase(): void {
  let host = "";
  try {
    host = new URL(process.env.DATABASE_URL ?? "").hostname;
  } catch {
    // Left empty: refused below.
  }
  if (["localhost", "127.0.0.1", "[::1]"].includes(host) && process.env.NODE_ENV !== "production") return;
  console.error(
    `Refusing to add sample data${host ? ` to ${host}` : ""}: it is only for a database on your own computer.\n` +
      "To set up a real practice, run: npm run practice:create",
  );
  process.exit(1);
}
