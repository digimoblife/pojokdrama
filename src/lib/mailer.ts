import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { SITE_NAME } from "./config";

/* Email transaksional lewat SMTP (penyedia apa pun: Brevo, Mailgun, Amazon SES, Zoho, dll.).
   Tanpa SMTP_HOST di pengembangan, email ditulis ke log server (tidak dikirim). */

let tx: Transporter | null = null;

function transport(): Transporter | null {
  if (tx) return tx;
  const host = process.env.SMTP_HOST;
  if (!host) return null;
  const port = Number(process.env.SMTP_PORT || 587);
  tx = nodemailer.createTransport({
    host, port, secure: port === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  });
  return tx;
}

export type Mail = { to: string; subject: string; text: string; html: string };

export async function sendMail(m: Mail): Promise<void> {
  const t = transport();
  if (!t) {
    if (process.env.NODE_ENV === "production") throw new Error("SMTP_HOST belum diatur: email tidak dapat dikirim");
    console.info(`\n[email dev] Kepada: ${m.to}\nSubjek: ${m.subject}\n${m.text}\n`);
    return;
  }
  await t.sendMail({ from: process.env.MAIL_FROM || `${SITE_NAME} <no-reply@pojokdrama.com>`, ...m });
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Kerangka HTML sederhana yang aman untuk klien email. */
export function mailHtml(title: string, paragraphs: string[], button?: { href: string; label: string }) {
  const ps = paragraphs.map((p) => `<p style="margin:0 0 14px;line-height:1.6">${esc(p)}</p>`).join("");
  const btn = button
    ? `<p style="margin:22px 0"><a href="${esc(button.href)}" style="background:#D6336C;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:10px;display:inline-block">${esc(button.label)}</a></p>
       <p style="margin:0 0 14px;font-size:13px;color:#666;line-height:1.6">Jika tombol tidak berfungsi, salin tautan ini ke browser:<br><span style="word-break:break-all">${esc(button.href)}</span></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#f6f3f4;font-family:Arial,Helvetica,sans-serif;color:#222">
<div style="max-width:520px;margin:0 auto;padding:28px 18px"><div style="background:#fff;border-radius:16px;padding:26px">
<h1 style="font-size:20px;margin:0 0 16px">${esc(title)}</h1>${ps}${btn}</div>
<p style="font-size:12px;color:#888;text-align:center;margin-top:14px">${esc(SITE_NAME)}</p></div></body></html>`;
}
