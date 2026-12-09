import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, lte, or } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { safeEqual, sign } from "./secrets";

const COOKIE = "pd_sess";
const GUEST = "pd_guest";
const TTL_MS = 30 * 86400e3;
const secure = process.env.NODE_ENV === "production";

export const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export async function startUserSession(userId: number, ip: string) {
  const token = randomBytes(32).toString("base64url");
  await db.insert(schema.userSessions).values({ tokenHash: sha(token), userId, expiresAt: new Date(Date.now() + TTL_MS), ip });
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: TTL_MS / 1000 });
}

export async function endUserSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.delete(schema.userSessions).where(eq(schema.userSessions.tokenHash, sha(token)));
  jar.set(COOKIE, "", { path: "/", maxAge: 0 });
}

export type Membership = { active: boolean; lifetime: boolean; endsAt: Date | null };
export type User = { id: number; name: string; email: string; role: "user" | "admin"; premium: Membership };

/** Membership aktif terpanjang. Lifetime menang; selain itu tanggal berakhir terjauh. */
export async function membershipOf(userId: number): Promise<Membership> {
  const now = new Date();
  const m = schema.memberships;
  const rows = await db.select().from(m)
    .where(and(eq(m.userId, userId), lte(m.startsAt, now), or(eq(m.isLifetime, true), gt(m.endsAt, now))))
    .orderBy(desc(m.isLifetime), desc(m.endsAt)).limit(1);
  const r = rows[0];
  if (!r) return { active: false, lifetime: false, endsAt: null };
  return { active: true, lifetime: r.isLifetime, endsAt: r.isLifetime ? null : r.endsAt };
}

export async function getUser(): Promise<User | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const u = schema.users, s = schema.userSessions;
  const [row] = await db.select({ id: u.id, name: u.name, email: u.email, role: u.role, banned: u.isBanned })
    .from(s).innerJoin(u, eq(u.id, s.userId))
    .where(and(eq(s.tokenHash, sha(token)), gt(s.expiresAt, new Date()))).limit(1);
  if (!row || row.banned) return null;
  return { id: row.id, name: row.name, email: row.email, role: row.role, premium: await membershipOf(row.id) };
}

export async function requireUser(next = "/akun"): Promise<User> {
  const u = await getUser();
  if (!u) redirect(`/masuk?next=${encodeURIComponent(next)}`);
  return u;
}

/** Cabut semua sesi login seorang pengguna (dipakai saat ganti kata sandi, nanti). */
export async function revokeAllSessions(userId: number) {
  await db.delete(schema.userSessions).where(eq(schema.userSessions.userId, userId));
}

/* ---------- tamu (PRD 3.3) ---------- */

/** Cookie tamu bertanda tangan: `{id}.{hmac}`. Dibaca saja, tidak dibuat. */
export async function readGuestId(): Promise<string | null> {
  const raw = (await cookies()).get(GUEST)?.value;
  if (!raw) return null;
  const [id, mac] = raw.split(".");
  if (!id || !mac || !/^[A-Za-z0-9_-]{16,40}$/.test(id) || !safeEqual(mac, sign(`guest:${id}`))) return null;
  return id;
}

/** Ambil id tamu, atau buat baru (hanya dari route handler / server action). */
export async function guestId(): Promise<string> {
  const cur = await readGuestId();
  if (cur) return cur;
  const id = randomBytes(16).toString("base64url");
  (await cookies()).set(GUEST, `${id}.${sign(`guest:${id}`)}`, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 400 * 86400 });
  return id;
}

