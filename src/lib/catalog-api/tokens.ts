import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";

export const SCOPES = ["catalog:read", "catalog:preview", "catalog:write"] as const;
export type Scope = (typeof SCOPES)[number];
export type ApiToken = typeof schema.apiTokens.$inferSelect;

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** Buat token baru. Token asli hanya dikembalikan di sini; yang tersimpan hanya hash-nya. */
export async function createToken(o: { name: string; scopes: Scope[]; expiresAt: Date | null; adminId: number | null }): Promise<{ id: number; token: string }> {
  const token = `pdk_${randomBytes(32).toString("base64url")}`;
  const [row] = await db.insert(schema.apiTokens).values({
    name: o.name.slice(0, 80), tokenHash: sha(token), prefix: token.slice(0, 8), scopes: o.scopes, expiresAt: o.expiresAt, createdBy: o.adminId,
  }).returning({ id: schema.apiTokens.id });
  return { id: row.id, token };
}

export async function revokeToken(id: number): Promise<void> {
  await db.update(schema.apiTokens).set({ revokedAt: new Date() }).where(and(eq(schema.apiTokens.id, id), isNull(schema.apiTokens.revokedAt)));
}

export const listTokens = () => db.select().from(schema.apiTokens).orderBy(desc(schema.apiTokens.createdAt));

/** Token valid = ada, belum dicabut, belum kedaluwarsa. */
export async function findToken(raw: string): Promise<ApiToken | null> {
  if (!/^pdk_[A-Za-z0-9_-]{20,100}$/.test(raw)) return null;
  const [row] = await db.select().from(schema.apiTokens).where(eq(schema.apiTokens.tokenHash, sha(raw))).limit(1);
  if (!row || row.revokedAt || (row.expiresAt && row.expiresAt.getTime() < Date.now())) return null;
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) {
    await db.update(schema.apiTokens).set({ lastUsedAt: new Date() }).where(eq(schema.apiTokens.id, row.id));
  }
  return row;
}
