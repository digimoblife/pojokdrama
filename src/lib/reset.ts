import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { SITE_URL } from "./config";
import { mailHtml, sendMail, type Mail } from "./mailer";
import { sha } from "./user-auth";

const RESET_TTL = 3600e3;

/** Kirim tautan reset (atau, untuk akun Google tanpa password, petunjuk masuk lewat Google).
    `wait` = tunggu email terkirim (admin ingin tahu hasilnya); false = kirim di latar belakang. */
export async function sendResetLink(u: { id: number; name: string; email: string; passwordHash: string | null }, ip: string, wait: boolean): Promise<"reset" | "google"> {
  const send = async (m: Mail) => {
    if (wait) await sendMail(m);
    else sendMail(m).catch((e) => console.error("Gagal mengirim email reset", e));
  };
  if (!u.passwordHash) {
    await send({
      to: u.email, subject: "Masuk ke PojokDrama dengan Google",
      text: `Halo ${u.name},\n\nAkunmu terdaftar lewat Google dan tidak memakai password. Masuk dengan tombol "Lanjut dengan Google" di ${SITE_URL}/masuk\n\nJika kamu tidak meminta ini, abaikan email ini.`,
      html: mailHtml("Masuk dengan Google", [`Halo ${u.name},`, "Akunmu terdaftar lewat Google dan tidak memakai password. Masuk dengan tombol \"Lanjut dengan Google\".", "Jika kamu tidak meminta ini, abaikan email ini."], { href: `${SITE_URL}/masuk`, label: "Buka halaman masuk" }),
    });
    return "google";
  }
  const token = randomBytes(32).toString("base64url");
  await db.insert(schema.passwordResets).values({ tokenHash: sha(token), userId: u.id, expiresAt: new Date(Date.now() + RESET_TTL), ip });
  const link = `${SITE_URL}/masuk/reset?token=${token}`;
  await send({
    to: u.email, subject: "Atur ulang password PojokDrama",
    text: `Halo ${u.name},\n\nBuka tautan ini untuk membuat password baru (berlaku 60 menit, sekali pakai):\n${link}\n\nJika kamu tidak meminta reset password, abaikan email ini. Password lamamu tetap berlaku.`,
    html: mailHtml("Atur ulang password", [`Halo ${u.name},`, "Tekan tombol di bawah untuk membuat password baru. Tautan berlaku 60 menit dan hanya bisa dipakai sekali.", "Jika kamu tidak meminta reset password, abaikan email ini. Password lamamu tetap berlaku."], { href: link, label: "Buat password baru" }),
  });
  return "reset";
}

/** Cari token reset yang masih berlaku. */
export async function findReset(token: string) {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  const r = schema.passwordResets;
  const [row] = await db.select().from(r)
    .where(and(eq(r.tokenHash, sha(token)), isNull(r.usedAt), gt(r.expiresAt, new Date()))).limit(1);
  return row ?? null;
}

