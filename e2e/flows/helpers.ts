import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import "dotenv/config";
import pg from "pg";

const FAKES = "http://127.0.0.1:5312";

/** Read from the sample-data script, so it is written down in 1 place. */
export const SAMPLE_PASSWORD = readFileSync("prisma/seed.ts", "utf8").match(/DEV_SEED_PASSWORD = "([^"]+)"/)![1];

export const SAMPLE = {
  admin: { email: "admin@purity.dev", home: "/admin/dashboard" },
  dentist: { email: "emily.avery@purity.dev", home: "/dashboard" },
  hygienist: { email: "dana.reyes@purity.dev", home: "/hygienist/dashboard" },
  reception: { email: "priya.nair@purity.dev", home: "/receptionist/dashboard" },
  patient: { email: "sarah.johnson@example.com", home: "/patient/dashboard" },
} as const;

/** Signs in through the sign-in page, in a browser of its own. */
export async function signIn(browser: Browser, email: string, password = SAMPLE_PASSWORD): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => url.pathname !== "/login");
  return page;
}

/** Looks at, or arranges, what a screen can't show: rows, and the passing of time. */
export async function sql<Row extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<Row[]> {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/postgres");
  url.search = "";
  url.pathname = "/purity_flows";
  const client = new pg.Client({ connectionString: url.href, options: "-c timezone=UTC" });
  await client.connect();
  try {
    return (await client.query<Row>(text, values)).rows;
  } finally {
    await client.end();
  }
}

export interface Mail {
  to: string;
  subject: string;
  body: string;
}

/** The emails that reached an address, once at least this many have. */
export async function mailTo(address: string, atLeast = 1): Promise<Mail[]> {
  let found: Mail[] = [];
  await expect
    .poll(
      async () => {
        const response = await fetch(`${FAKES}/mail?to=${encodeURIComponent(address)}`);
        found = (await response.json()) as Mail[];
        return found.length;
      },
      { message: `emails to ${address}` },
    )
    .toBeGreaterThanOrEqual(atLeast);
  return found;
}

/** The link in the newest email to an address. */
export async function linkFor(address: string, atLeast = 1): Promise<string> {
  const mails = await mailTo(address, atLeast);
  const link = mails[mails.length - 1].body.match(/https:\/\/localhost:\d+\/reset-password\?token=[\w-]+/)?.[0];
  expect(link, "link in the email").toBeTruthy();
  return link!;
}

/** No accessibility faults, and nothing wider than the screen. */
export async function expectSoundPage(page: Page) {
  // A colour halfway through a fade would be judged as if it stayed that way.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    ),
  );
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
}

/** A Tuesday at least this many days away, as "2027-01-12". Far from sample visits and weekends. */
export function futureTuesday(daysAway: number): string {
  const day = new Date(Date.now() + daysAway * 86_400_000);
  while (day.getUTCDay() !== 2) day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

const BASE = "https://localhost:5314";

/** Every server action in the build, by name. */
export function actionIds(): Record<string, string> {
  const manifest = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8")) as {
    node: Record<string, { exportedName: string }>;
  };
  return Object.fromEntries(Object.entries(manifest.node).map(([id, { exportedName }]) => [exportedName, id]));
}

export interface Answer {
  ok?: boolean;
  error?: string;
  [key: string]: unknown;
}

/** Calls an action as whoever `caller` is signed in as. */
export async function act(caller: APIRequestContext, path: string, name: string, ...args: unknown[]): Promise<Answer> {
  const id = actionIds()[name];
  if (!id) throw new Error(`No action called ${name}`);
  const response = await caller.post(`${BASE}${path}`, {
    headers: { "Next-Action": id, "Content-Type": "text/plain;charset=UTF-8", Accept: "text/x-component", Origin: BASE },
    data: JSON.stringify(args),
    maxRedirects: 0,
  });
  const line = (await response.text()).match(/^1:(.*)$/m)?.[1];
  try {
    return JSON.parse(line ?? "") as Answer;
  } catch {
    return { ok: false, status: response.status() };
  }
}

/** A fingerprint of everything that matters, to prove that nothing changed. */
export async function fingerprint(): Promise<string> {
  const tables = await sql<{ name: string }>(
    `select table_name as name from information_schema.tables where table_schema = 'public'
       and table_name not in ('_prisma_migrations', 'rate_limits', 'audit_logs', 'sessions')`,
  );
  const parts = tables.map(({ name }) => {
    // Being signed in moves this on its own.
    return `select '${name}' as t, md5(coalesce(string_agg(x::text, '|' order by x::text), '')) as h from "${name}" x`;
  });
  return JSON.stringify(await sql(`${parts.join(" union all ")} order by t`));
}
