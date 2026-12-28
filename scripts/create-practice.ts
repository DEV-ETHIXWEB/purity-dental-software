import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { createPasswordLink, unusablePasswordHash } from "../src/lib/auth/password-links";
import { prisma } from "../src/lib/prisma";
import { isEmail } from "../src/lib/validation/contact";

/**
 * Creates a real practice and its first admin: `npm run practice:create`.
 *
 * Works on whichever database DATABASE_URL points at. Nobody types or sees a
 * password: it prints a link, and the admin chooses their own.
 *
 * `npm run practice:create -- --new-link` makes a new link for an existing
 * admin, for when nobody can sign in and email isn't connected yet.
 */

/** Asks until the answer passes the check. */
async function ask(question: string, problem: (answer: string) => string | null, fallback = ""): Promise<string> {
  for (;;) {
    const answer = (await terminal.question(`${question}${fallback ? ` [${fallback}]` : ""}: `)).trim() || fallback;
    const wrong = problem(answer);
    if (!wrong) return answer;
    console.log(`  ${wrong}`);
  }
}

const required = (answer: string) => (answer && answer.length <= 120 ? null : "Please enter up to 120 characters.");

function timeZoneProblem(zone: string): string | null {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return null;
  } catch {
    return "Not a known time zone. Example: America/Chicago";
  }
}

function addressProblem(address: string): string | null {
  try {
    const { protocol, hostname } = new URL(address);
    const isLocal = hostname === "localhost" || hostname === "127.0.0.1";
    return protocol === "https:" || isLocal ? null : "Start it with https://";
  } catch {
    return "Enter the full address. Example: https://portal.example.com";
  }
}

const terminal = createInterface({ input: process.stdin, output: process.stdout });

const emailProblem = (answer: string) => (isEmail(answer) ? null : "Not a valid email address.");

/** Goes into the link that is printed. */
async function askAppAddress(): Promise<void> {
  process.env.NEXT_PUBLIC_APP_URL = await ask(
    "Address of the live app",
    addressProblem,
    process.env.NEXT_PUBLIC_APP_URL,
  );
}

async function printLink(userId: string, name: string): Promise<void> {
  const link = await createPasswordLink(userId, "INVITE");
  console.log(`\nGive this link to ${name} only. It works once, for 7 days:\n\n${link}\n`);
}

async function newLink(databaseHost: string) {
  console.log(`Making a new password link for an admin in the database on ${databaseHost}.\n`);
  const email = (await ask("Admin's email", emailProblem)).toLowerCase();
  await askAppAddress();
  const admin = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, role: true, isActive: true },
  });
  // Everyone else gets theirs from an admin, inside the app.
  if (!admin || admin.role !== "ADMIN" || !admin.isActive) throw new Error(`${email} isn't an active admin.`);
  await printLink(admin.id, admin.name);
}

async function main() {
  const databaseHost = new URL(process.env.DATABASE_URL ?? "").hostname;
  if (process.argv.includes("--new-link")) return newLink(databaseHost);
  console.log(`Creating a practice in the database on ${databaseHost}.\n`);

  const name = await ask("Practice name", required);
  const timezone = await ask("Time zone", timeZoneProblem, "America/New_York");
  const adminName = await ask("Admin's full name", required);
  const email = (await ask("Admin's email", emailProblem)).toLowerCase();
  await askAppAddress();

  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
    throw new Error(`${email} already has an account. For a new link: npm run practice:create -- --new-link`);
  }
  const passwordHash = await unusablePasswordHash();
  const { users } = await prisma.organization.create({
    data: { name, timezone, users: { create: { role: "ADMIN", name: adminName, email, passwordHash } } },
    select: { users: { select: { id: true } } },
  });

  console.log(`\n${name} is ready.`);
  await printLink(users[0].id, adminName);
}

main()
  .catch((error: unknown) => {
    const code = error instanceof TypeError ? "DATABASE_URL isn't set to a database address." : null;
    console.error(`\nNothing was created. ${code ?? (error instanceof Error ? error.message : "Unknown error")}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    terminal.close();
    await prisma.$disconnect().catch(() => {});
  });
