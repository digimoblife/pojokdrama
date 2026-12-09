import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";

export const ADMIN_PATH = "/dashboard/admin";
const COOKIE = "pd_admin";
const TTL_MS = 12 * 3600e3;

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export async function clientIp(): Promise<string> {
  const h = await headers();
  // Di belakang nginx kita, X-Forwarded-For diisi proxy tepercaya. Ambil entri pertama.
  return h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "unknown";
}

export async function startAdminSession(userId: number) {
  const token = randomBytes(32).toString("base64url");
  await db.insert(schema.adminSessions).values({
    tokenHash: sha(token), userId, expiresAt: new Date(Date.now() + TTL_MS), ip: await clientIp(),
  });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict",
    path: ADMIN_PATH, maxAge: TTL_MS / 1000,
  });
}

export async function endAdminSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.delete(schema.adminSessions).where(eq(schema.adminSessions.tokenHash, sha(token)));
  jar.set(COOKIE, "", { path: ADMIN_PATH, maxAge: 0 });
}

export type Admin = { id: number; name: string; email: string };

export async function getAdmin(): Promise<Admin | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [row] = await db
    .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, role: schema.users.role, banned: schema.users.isBanned })
    .from(schema.adminSessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.adminSessions.userId))
    .where(and(eq(schema.adminSessions.tokenHash, sha(token)), gt(schema.adminSessions.expiresAt, new Date())))
    .limit(1);
  if (!row || row.role !== "admin" || row.banned) return null;
  return { id: row.id, name: row.name, email: row.email };
}

/** Wajib dipanggil di setiap halaman dan server action admin (layout saja tidak cukup). */
export async function requireAdmin(): Promise<Admin> {
  const a = await getAdmin();
  if (!a) redirect(`${ADMIN_PATH}/login`);
  return a;
}

export async function audit(adminId: number, action: string, entity?: string, entityId?: string | number, before?: unknown, after?: unknown) {
  await db.insert(schema.auditLogs).values({
    adminId, action, entity, entityId: entityId == null ? null : String(entityId),
    before: before === undefined ? null : before, after: after === undefined ? null : after,
  });
}

/* Pembatas percobaan login (di memori; cukup untuk satu instance, lihat PRD 10.5). */
const attempts = new Map<string, { n: number; first: number }>();
const WINDOW = 10 * 60e3;
const MAX = 5;
export function loginBlocked(key: string): boolean {
  const a = attempts.get(key);
  if (!a) return false;
  if (Date.now() - a.first > WINDOW) return false;
  return a.n >= MAX;
}
export function loginFailed(key: string) {
  const a = attempts.get(key);
  if (!a || Date.now() - a.first > WINDOW) attempts.set(key, { n: 1, first: Date.now() });
  else a.n++;
}
export function loginOk(key: string) { attempts.set(key, { n: 0, first: Date.now() }); }
