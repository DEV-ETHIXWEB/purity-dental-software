/**
 * Everything the flow tests need, started by playwright.flows.config.ts:
 *
 *  - a fresh database called `purity_flows` on this computer, with sample data
 *  - a mail server that keeps the emails it is given, readable at /mail
 *  - a stand-in for Stripe, with a page where the test presses "Pay"
 *  - the production build of the app, pointed at all three, behind HTTPS as
 *    it is when hosted (Safari won't keep someone signed in without it)
 *
 * The stand-ins are only for tests. The app has no test mode of its own: it
 * runs exactly the code a practice runs.
 */
import "dotenv/config";
import { spawn, spawnSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { connect, createServer as createTcpServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer as createTlsServer } from "node:tls";
import pg from "pg";

const DATABASE = "purity_flows";
const { APP_PORT, HTTPS_PORT, FAKES_PORT, SMTP_PORT } = process.env;
const APP = `https://localhost:${HTTPS_PORT}`;
const FAKES = `http://127.0.0.1:${FAKES_PORT}`;
const WEBHOOK_SECRET = `whsec_${randomBytes(16).toString("hex")}`;

// --- Database -------------------------------------------------------------

const url = new URL(process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/postgres");
if (!["localhost", "127.0.0.1"].includes(url.hostname)) {
  throw new Error("The flow tests only run against a database on this computer.");
}
url.search = "";
url.pathname = "/postgres";
const admin = new pg.Client({ connectionString: url.href });
await admin.connect();
await admin.query(`DROP DATABASE IF EXISTS ${DATABASE} WITH (FORCE)`);
await admin.query(`CREATE DATABASE ${DATABASE}`);
await admin.end();
url.pathname = `/${DATABASE}`;

const base = { ...process.env, DATABASE_URL: url.href, DIRECT_DATABASE_URL: "", DATABASE_URL_UNPOOLED: "" };
for (const args of [["prisma", "migrate", "deploy"], ["tsx", "prisma/seed.ts"]]) {
  const { status } = spawnSync("npx", args, { stdio: "inherit", env: { ...base, NODE_ENV: "development" } });
  if (status !== 0) process.exit(1);
}

// --- Mail -----------------------------------------------------------------

const mail = [];

/** Undoes quoted-printable, the encoding nodemailer uses for long lines. */
function decode(body) {
  const bytes = body
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  return Buffer.from(bytes, "latin1").toString("utf8");
}

createTcpServer((socket) => {
  let buffer = "";
  let to = null;
  let inBody = false;
  const say = (line) => socket.write(`${line}\r\n`);
  socket.on("error", () => {});
  socket.on("data", (chunk) => {
    buffer += chunk.toString("latin1");
    for (;;) {
      const end = buffer.indexOf(inBody ? "\r\n.\r\n" : "\r\n");
      if (end < 0) return;
      const text = buffer.slice(0, end);
      buffer = buffer.slice(end + (inBody ? 5 : 2));
      if (inBody) {
        mail.push({ to, subject: text.match(/^Subject: (.*)$/m)?.[1] ?? "", body: decode(text) });
        inBody = false;
        say("250 Kept");
      } else if (/^DATA/i.test(text)) {
        inBody = true;
        say("354 Go on");
      } else if (/^QUIT/i.test(text)) {
        say("221 Bye");
        socket.end();
      } else {
        to = text.match(/^RCPT TO:<(.+?)>/i)?.[1] ?? to;
        say("250 OK");
      }
    }
  });
  say("220 test mail");
}).listen(SMTP_PORT, "127.0.0.1");

// --- Stripe ---------------------------------------------------------------

const checkouts = new Map();
const byKey = new Map();

function signedWebhook(session) {
  const body = JSON.stringify({
    id: `evt_${randomBytes(8).toString("hex")}`,
    object: "event",
    type: "checkout.session.completed",
    data: { object: session },
  });
  const time = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", WEBHOOK_SECRET).update(`${time}.${body}`).digest("hex");
  return fetch(`http://localhost:${APP_PORT}/api/stripe/webhook`, {
    method: "POST",
    headers: { "stripe-signature": `t=${time},v1=${signature}` },
    body,
  });
}

createHttpServer(async (request, response) => {
  let body = "";
  for await (const chunk of request) body += chunk;
  const { pathname, searchParams } = new URL(request.url, FAKES);
  const json = (value, status = 200) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(value));
  };

  if (pathname === "/mail") return json(mail.filter((m) => m.to === searchParams.get("to")));
  if (pathname === "/checkouts") return json([...checkouts.values()]);

  // What the app's Stripe library calls.
  if (pathname === "/v1/checkout/sessions" && request.method === "POST") {
    const key = request.headers["idempotency-key"];
    if (byKey.has(key)) return json(byKey.get(key));
    const form = new URLSearchParams(body);
    const id = `cs_test_${randomBytes(8).toString("hex")}`;
    const session = {
      id,
      object: "checkout.session",
      url: `${FAKES}/pay/${id}`,
      status: "open",
      payment_status: "unpaid",
      payment_intent: null,
      currency: form.get("line_items[0][price_data][currency]"),
      amount_total: Number(form.get("line_items[0][price_data][unit_amount]")),
      metadata: {
        invoiceId: form.get("metadata[invoiceId]"),
        organizationId: form.get("metadata[organizationId]"),
      },
      success_url: form.get("success_url"),
      cancel_url: form.get("cancel_url"),
      sent: body,
    };
    checkouts.set(id, session);
    byKey.set(key, session);
    return json(session);
  }
  const [, id, action] = pathname.match(/^\/v1\/checkout\/sessions\/(\w+)(?:\/(\w+))?$/) ?? [];
  if (id) {
    const session = checkouts.get(id);
    if (!session) return json({ error: { message: "No such checkout.session" } }, 404);
    if (action === "expire") session.status = "expired";
    return json(session);
  }

  // The page the patient sees, and what pressing "Pay" does.
  const session = checkouts.get(pathname.split("/")[2]);
  if (pathname.startsWith("/pay/") && session) {
    if (request.method === "POST") {
      session.status = "complete";
      session.payment_status = "paid";
      session.payment_intent = `pi_test_${randomBytes(8).toString("hex")}`;
      // Stripe repeats webhooks now and then, so the app always gets two.
      await signedWebhook(session);
      await signedWebhook(session);
      response.writeHead(303, { location: session.success_url.replace("{CHECKOUT_SESSION_ID}", session.id) });
      return response.end();
    }
    response.writeHead(200, { "content-type": "text/html" });
    return response.end(
      `<h1>Stand-in for Stripe</h1><form method="post"><button>Pay</button></form><a href="${session.cancel_url}">Back</a>`,
    );
  }
  return json({ error: { message: "Not found" } }, 404);
}).listen(FAKES_PORT, "127.0.0.1");

// --- HTTPS ----------------------------------------------------------------

/** A certificate that lasts a day, made afresh and thrown away. */
function certificate() {
  const folder = mkdtempSync(join(tmpdir(), "purity-flows-"));
  const [key, cert] = [join(folder, "key.pem"), join(folder, "cert.pem")];
  const { status, stderr } = spawnSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-keyout", key, "-out", cert,
    "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost",
  ]);
  if (status !== 0) throw new Error(`Couldn't make a certificate: ${stderr}`);
  const pair = { key: readFileSync(key), cert: readFileSync(cert) };
  rmSync(folder, { recursive: true });
  return pair;
}

createTlsServer(certificate(), (secure) => {
  const plain = connect(Number(APP_PORT), "localhost");
  secure.pipe(plain).pipe(secure);
  secure.on("error", () => plain.destroy());
  plain.on("error", () => secure.destroy());
}).listen(HTTPS_PORT, "127.0.0.1");

// --- The app --------------------------------------------------------------

const app = spawn("npx", ["next", "start", "-p", APP_PORT], {
  stdio: "inherit",
  env: {
    ...base,
    NODE_ENV: "production",
    NODE_OPTIONS: `--import ${new URL("stripe-redirect.mjs", import.meta.url).href}`,
    NEXT_PUBLIC_APP_URL: APP,
    SMTP_URL: `smtp://127.0.0.1:${SMTP_PORT}`,
    EMAIL_FROM: "Purity tests <tests@purity.test>",
    STRIPE_SECRET_KEY: "sk_test_stand_in",
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    CRON_SECRET: "flow-tests",
    FAKES_PORT,
  },
});
app.on("exit", (code) => process.exit(code ?? 1));
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    app.kill(signal);
    process.exit(0);
  });
}
