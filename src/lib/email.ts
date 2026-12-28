import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { getEnv, isProduction } from "@/lib/env";
import { reportFailure } from "@/lib/report-failure";

/**
 * Outgoing email, over any SMTP provider the practice uses.
 *
 * Email is not a private channel, so nothing here may carry a patient's
 * treatment, diagnosis, balance or message text. Emails say that something is
 * waiting and link to the portal, where it is read behind a sign-in.
 *
 * Without `SMTP_URL` and `EMAIL_FROM` nothing is sent and `sendEmail` returns
 * false. Callers that depend on delivery check for that and offer another way
 * (staff can copy an invitation link, for example).
 */

export interface EmailMessage {
  to: string;
  subject: string;
  heading: string;
  /** One string per paragraph. Plain text; escaped before it reaches the HTML. */
  paragraphs: string[];
  action?: { label: string; url: string };
  /** The practice the email comes from. */
  practice: { name: string; phone?: string | null };
}

export function emailConfigured(): boolean {
  const { SMTP_URL, EMAIL_FROM } = getEnv();
  return Boolean(SMTP_URL && EMAIL_FROM);
}

/** Every mail server has to encrypt, except a test one on this computer. */
export function mustEncrypt(smtpUrl: string): boolean {
  try {
    return !["localhost", "127.0.0.1"].includes(new URL(smtpUrl).hostname);
  } catch {
    return true;
  }
}

let transporter: Transporter | null = null;

function getTransporter(url: string): Transporter {
  transporter ??= nodemailer.createTransport({
    url,
    // Without this, a mail server that offers no encryption gets sign-in links in the open.
    requireTLS: mustEncrypt(url),
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return transporter;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function footer({ name, phone }: EmailMessage["practice"]): string {
  return phone
    ? `Sent by ${name}. Questions? Call ${phone}.`
    : `Sent by ${name}.`;
}

function renderText(message: EmailMessage): string {
  return [
    message.heading,
    ...message.paragraphs,
    ...(message.action ? [`${message.action.label}: ${message.action.url}`] : []),
    footer(message.practice),
  ].join("\n\n");
}

/** Table layout and inline styles, because that is what email apps render reliably. */
function renderHtml(message: EmailMessage): string {
  const paragraphs = message.paragraphs
    .map((p) => `<p style="margin:0 0 16px;font-size:16px;line-height:24px;color:#3f4a5a">${escapeHtml(p)}</p>`)
    .join("");
  const button = message.action
    ? `<p style="margin:8px 0 24px"><a href="${escapeHtml(message.action.url)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#0072c6;color:#ffffff;font-size:16px;font-weight:600;text-decoration:none">${escapeHtml(message.action.label)}</a></p>
<p style="margin:0 0 16px;font-size:13px;line-height:20px;color:#5b6675;word-break:break-all">Or open this link: ${escapeHtml(message.action.url)}</p>`
    : "";
  return `<!doctype html>
<html lang="en"><body style="margin:0;padding:0;background:#f4f7fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f7fb"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px"><tr><td style="padding:32px">
<p style="margin:0 0 20px;font-size:15px;font-weight:600;color:#0072c6">${escapeHtml(message.practice.name)}</p>
<h1 style="margin:0 0 16px;font-size:22px;line-height:30px;color:#16202e">${escapeHtml(message.heading)}</h1>
${paragraphs}${button}
<p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #e3e9f1;font-size:13px;line-height:20px;color:#5b6675">${escapeHtml(footer(message.practice))}</p>
</td></tr></table></td></tr></table></body></html>`;
}

/** Sends one email. Resolves to whether it was handed to the mail provider; never throws. */
export async function sendEmail(message: EmailMessage): Promise<boolean> {
  const { SMTP_URL, EMAIL_FROM } = getEnv();
  if (!SMTP_URL || !EMAIL_FROM) {
    // Lets the flows be tried locally. Never in production: these hold sign-in links.
    if (!isProduction()) console.log(`[email not set up] To ${message.to}\n${renderText(message)}`);
    return false;
  }

  try {
    await getTransporter(SMTP_URL).sendMail({
      from: EMAIL_FROM,
      to: message.to,
      subject: message.subject,
      text: renderText(message),
      html: renderHtml(message),
    });
    return true;
  } catch (error) {
    // The reason only: the message object holds the address and any sign-in link.
    reportFailure("Sending email", error);
    return false;
  }
}
