import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { SITE_URL } from "./config";
import { safeEqual, sign } from "./secrets";

/* Login Google dengan OAuth 2.0 Authorization Code + PKCE (PRD 9.1).
   Tanpa pustaka: dua permintaan ke Google (otorisasi di browser, tukar kode di server). */

export const OAUTH_COOKIE = "pd_oauth";
export const OAUTH_PATH = "/api/auth/google";

export function googleConfigured() {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}
export const redirectUri = () => `${SITE_URL.replace(/\/$/, "")}${OAUTH_PATH}/callback`;

type Flow = { s: string; v: string; n: string; next: string };

/** Nilai cookie bertanda tangan berisi state, verifier PKCE, nonce, dan tujuan setelah masuk. */
export function packFlow(f: Flow): string {
  const body = Buffer.from(JSON.stringify(f)).toString("base64url");
  return `${body}.${sign(`oauth:${body}`)}`;
}
export function unpackFlow(raw: string | undefined): Flow | null {
  if (!raw) return null;
  const [body, mac] = raw.split(".");
  if (!body || !mac || !safeEqual(mac, sign(`oauth:${body}`))) return null;
  try { return JSON.parse(Buffer.from(body, "base64url").toString()) as Flow; } catch { return null; }
}

export function startFlow(next: string): { url: string; cookie: string } {
  const f: Flow = { s: randomBytes(16).toString("base64url"), v: randomBytes(48).toString("base64url"), n: randomBytes(16).toString("base64url"), next };
  const challenge = createHash("sha256").update(f.v).digest("base64url");
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: redirectUri(), response_type: "code",
    scope: "openid email profile", state: f.s, nonce: f.n, code_challenge: challenge, code_challenge_method: "S256",
    prompt: "select_account",
  });
  return { url: `https://accounts.google.com/o/oauth2/v2/auth?${q}`, cookie: packFlow(f) };
}

export type GoogleProfile = { sub: string; email: string; emailVerified: boolean; name: string };

/** Tukar kode dengan token. id_token diterima langsung dari Google lewat HTTPS dengan client secret kita,
    jadi sesuai OpenID Connect cukup memeriksa iss, aud, exp, dan nonce (tanda tangan tidak wajib dicek). */
export async function exchangeCode(code: string, f: Flow): Promise<GoogleProfile | null> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(10000),
    body: new URLSearchParams({
      code, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri(), grant_type: "authorization_code", code_verifier: f.v,
    }),
  }).catch(() => null);
  if (!res?.ok) return null;
  const tok = await res.json().catch(() => null) as { id_token?: string } | null;
  const parts = tok?.id_token?.split(".");
  if (!parts || parts.length !== 3) return null;
  let p: Record<string, unknown>;
  try { p = JSON.parse(Buffer.from(parts[1], "base64url").toString()); } catch { return null; }
  const issOk = p.iss === "https://accounts.google.com" || p.iss === "accounts.google.com";
  if (!issOk || p.aud !== process.env.GOOGLE_CLIENT_ID || !(Number(p.exp) * 1000 > Date.now()) || p.nonce !== f.n) return null;
  if (typeof p.sub !== "string" || typeof p.email !== "string") return null;
  const email = p.email.toLowerCase();
  const name = (typeof p.name === "string" && p.name.trim()) || email.split("@")[0];
  return { sub: p.sub, email, emailVerified: p.email_verified === true || p.email_verified === "true", name: name.slice(0, 60) };
}

export type LinkResult = { userId: number; created: boolean } | { error: string };

/** Cocokkan profil Google ke akun: sudah tertaut, tautkan ke email terverifikasi yang sama, atau buat akun baru. */
export async function linkGoogleUser(g: GoogleProfile, canCreate: boolean): Promise<LinkResult> {
  const u = schema.users;
  const [byGoogle] = await db.select().from(u).where(eq(u.googleId, g.sub)).limit(1);
  if (byGoogle) return byGoogle.isBanned ? { error: "Akun ini ditangguhkan." } : { userId: byGoogle.id, created: false };
  if (!g.emailVerified) return { error: "Email Google ini belum terverifikasi. Gunakan akun Google lain atau daftar dengan email." };
  const [byEmail] = await db.select().from(u).where(eq(u.email, g.email)).limit(1);
  if (byEmail) {
    if (byEmail.isBanned) return { error: "Akun ini ditangguhkan." };
    if (byEmail.googleId && byEmail.googleId !== g.sub) return { error: "Email ini sudah tertaut ke akun Google lain." };
    await db.update(u).set({ googleId: g.sub }).where(eq(u.id, byEmail.id));
    return { userId: byEmail.id, created: false };
  }
  if (!canCreate) return { error: "Batas pendaftaran dari jaringan ini tercapai hari ini. Coba lagi besok." };
  try {
    const [row] = await db.insert(u).values({ name: g.name, email: g.email, googleId: g.sub, passwordHash: null }).returning({ id: u.id });
    return { userId: row.id, created: true };
  } catch {
    return { error: "Gagal membuat akun. Coba lagi." };
  }
}
