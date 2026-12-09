"use server";

import { track } from "@/lib/analytics";
import { and, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { clientIp } from "@/lib/admin-auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { endUserSession, revokeAllSessions, startUserSession } from "@/lib/user-auth";
import { findReset, sendResetLink } from "@/lib/reset";
import { hit, limited, resetHits } from "@/lib/limiter";

const DAY = 86400e3, TEN_MIN = 600e3;
const EMAIL = /^[^\s@]{1,64}@[^\s@]+\.[a-z]{2,}$/i;
/** Domain email sekali pakai yang umum (PRD 9.1). Daftar dapat diperluas. */
const DISPOSABLE = new Set([
  "mailinator.com", "guerrillamail.com", "10minutemail.com", "tempmail.com", "temp-mail.org", "yopmail.com",
  "trashmail.com", "sharklasers.com", "getnada.com", "dispostable.com", "maildrop.cc", "throwawaymail.com",
  "fakeinbox.com", "moakt.com", "emailondeck.com", "mintemail.com", "tempail.com", "mohmal.com",
]);

/** Hanya jalur lokal (mencegah open redirect). */
function safeNext(v: FormDataEntryValue | null): string {
  const s = String(v ?? "");
  return s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\") && s.length < 300 ? s : "/";
}

function back(tab: "masuk" | "daftar", next: string, err: string, email = ""): never {
  const p = new URLSearchParams({ err });
  if (tab === "daftar") p.set("tab", "daftar");
  if (next !== "/") p.set("next", next);
  if (email) p.set("email", email);
  redirect(`/masuk?${p}`);
}

export async function loginUser(fd: FormData) {
  const next = safeNext(fd.get("next"));
  const email = String(fd.get("email") ?? "").trim().toLowerCase().slice(0, 200);
  const password = String(fd.get("password") ?? "");
  const ip = await clientIp();
  const key = `login:${ip}|${email}`;
  if (limited(key, 5, TEN_MIN) || limited(`login-ip:${ip}`, 30, TEN_MIN)) back("masuk", next, "Terlalu banyak percobaan. Coba lagi dalam 10 menit.", email);
  const [u] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
  const ok = await verifyPassword(password, u?.passwordHash ?? null);
  if (!u || !ok || u.isBanned) {
    hit(key, TEN_MIN); hit(`login-ip:${ip}`, TEN_MIN);
    back("masuk", next, u?.isBanned && ok ? "Akun ini ditangguhkan." : "Email atau password salah.", email);
  }
  resetHits(key);
  await startUserSession(u.id, ip);
  redirect(next);
}

export async function registerUser(fd: FormData) {
  const next = safeNext(fd.get("next"));
  const name = String(fd.get("name") ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  const ip = await clientIp();
  if (limited(`reg:${ip}`, 5, DAY)) back("daftar", next, "Batas pendaftaran dari jaringan ini tercapai hari ini. Coba lagi besok.");
  if (name.length < 2) back("daftar", next, "Nama minimal 2 karakter.", email);
  if (email.length > 200 || !EMAIL.test(email)) back("daftar", next, "Format email tidak valid.", email);
  if (DISPOSABLE.has(email.split("@")[1])) back("daftar", next, "Gunakan alamat email biasa, bukan email sekali pakai.", email);
  if (password.length < 8 || password.length > 200) back("daftar", next, "Password minimal 8 karakter.", email);

  const [exists] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email)).limit(1);
  if (exists) back("daftar", next, "Email ini sudah terdaftar. Silakan masuk.", email);
  let id: number;
  try {
    [{ id }] = await db.insert(schema.users).values({ name, email, passwordHash: await hashPassword(password) }).returning({ id: schema.users.id });
  } catch {
    back("daftar", next, "Email ini sudah terdaftar. Silakan masuk.", email);
  }
  hit(`reg:${ip}`, DAY);
  await track({ type: "signup", path: "/masuk" });
  await startUserSession(id, ip);
  redirect(next);
}

export async function logoutUser() {
  await endUserSession();
  redirect("/");
}

/* ---------- lupa dan reset password (PRD 9.1) ---------- */

const HOUR = 3600e3;

/** Respons selalu sama, ada atau tidak ada akunnya, agar keberadaan email tidak bocor. */
export async function requestReset(fd: FormData) {
  const email = String(fd.get("email") ?? "").trim().toLowerCase().slice(0, 200);
  const ip = await clientIp();
  const done = () => redirect(`/masuk/lupa?sent=1&email=${encodeURIComponent(email)}`);
  if (!EMAIL.test(email)) redirect("/masuk/lupa?err=" + encodeURIComponent("Format email tidak valid."));
  if (limited(`reset-ip:${ip}`, 10, HOUR)) redirect("/masuk/lupa?err=" + encodeURIComponent("Terlalu banyak permintaan dari jaringan ini. Coba lagi dalam 1 jam."));
  hit(`reset-ip:${ip}`, HOUR);
  if (limited(`reset-mail:${email}`, 3, HOUR)) done();
  hit(`reset-mail:${email}`, HOUR);

  const [u] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
  if (!u || u.isBanned) done();
  try {
    // Email dikirim di latar belakang supaya waktu respons tidak membedakan akun ada atau tidak.
    await sendResetLink(u, ip, false);
  } catch (e) {
    console.error("Gagal membuat token reset", e);
  }
  done();
}

export async function doReset(fd: FormData) {
  const token = String(fd.get("token") ?? "");
  const pw = String(fd.get("password") ?? ""), pw2 = String(fd.get("password2") ?? "");
  const back = (err: string) => redirect(`/masuk/reset?token=${encodeURIComponent(token)}&err=${encodeURIComponent(err)}`);
  const ip = await clientIp();
  if (limited(`reset-do:${ip}`, 20, HOUR)) back("Terlalu banyak percobaan. Coba lagi nanti.");
  hit(`reset-do:${ip}`, HOUR);
  const row = await findReset(token);
  if (!row) redirect("/masuk/reset?invalid=1");
  if (pw.length < 8 || pw.length > 200) back("Password minimal 8 karakter.");
  if (pw !== pw2) back("Konfirmasi password tidak sama.");

  const r = schema.passwordResets;
  // Tandai terpakai secara atomik supaya token tidak bisa dipakai dua kali.
  const [claimed] = await db.update(r).set({ usedAt: new Date() }).where(and(eq(r.id, row.id), isNull(r.usedAt))).returning({ id: r.id });
  if (!claimed) redirect("/masuk/reset?invalid=1");
  await db.update(schema.users).set({ passwordHash: await hashPassword(pw) }).where(eq(schema.users.id, row.userId));
  await db.update(r).set({ usedAt: new Date() }).where(and(eq(r.userId, row.userId), isNull(r.usedAt)));
  await revokeAllSessions(row.userId);
  await endUserSession();
  redirect("/masuk?ok=" + encodeURIComponent("Password berhasil diganti. Silakan masuk dengan password baru. Semua sesi lama sudah dikeluarkan."));
}
