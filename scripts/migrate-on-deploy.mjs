import { spawnSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import pg from "pg";

/**
 * Brings the hosted database up to date before a production build, so new code
 * never runs against old tables. Runs as part of `vercel-build`.
 *
 * Skipped for preview builds, which must not change the live database, and
 * when there is no database yet. If an update fails, the build stops and the
 * version that is live now stays live.
 */

const ATTEMPTS = 3;
// The same order as in prisma.config.ts.
const url =
  process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

function skip(reason) {
  console.warn(`\n[database] Not updated: ${reason}\n`);
  process.exit(0);
}

async function canConnect() {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 10_000 });
    // Without a listener, a connection dropped later would crash this script.
    client.on("error", () => {});
    try {
      await client.connect();
      await client.end();
      return true;
    } catch (error) {
      // The message can hold the address, so only its code is printed.
      console.warn(`[database] Attempt ${attempt} of ${ATTEMPTS} failed (${error.code ?? "no reply"}).`);
      if (attempt < ATTEMPTS) await wait(3_000);
    }
  }
  return false;
}

if (process.env.VERCEL && process.env.VERCEL_ENV !== "production") skip("this is a preview build.");
if (!url) skip("DATABASE_URL isn't set. The site will open, but nobody can sign in.");
if (!(await canConnect())) skip("the database can't be reached. The site will open, but nobody can sign in.");

const { status } = spawnSync("npx", ["prisma", "migrate", "deploy"], { stdio: "inherit" });
if (status !== 0) {
  console.error("\n[database] The update failed, so this version was not published. The live site is unchanged.\n");
  process.exit(1);
}
