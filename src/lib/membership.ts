import "server-only";
import { and, eq, gt, isNull, lte, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { membershipOf } from "./user-auth";

/* Aturan membership (PRD 4.2). Dipakai admin (manual) dan nanti webhook pembayaran (order). */

export type Grant = { userId: number; days: number | null; source: "order" | "manual"; orderId?: number; note: string };

/** Stacking: ends = max(sekarang, ends saat ini) + durasi. Lifetime langsung lifetime.
    Pemegang lifetime tidak dapat menerima paket berdurasi. */
export async function grantMembership(g: Grant): Promise<{ ok: true; endsAt: Date | null } | { error: string }> {
  const cur = await membershipOf(g.userId);
  if (cur.active && cur.lifetime) return { error: "Pengguna ini sudah Premium Lifetime." };
  const now = new Date();
  if (g.days === null) {
    await db.insert(schema.memberships).values({ userId: g.userId, orderId: g.orderId, startsAt: now, endsAt: null, isLifetime: true, source: g.source, note: g.note });
    return { ok: true, endsAt: null };
  }
  const base = cur.active && cur.endsAt && cur.endsAt > now ? cur.endsAt : now;
  const endsAt = new Date(base.getTime() + g.days * 86400e3);
  await db.insert(schema.memberships).values({ userId: g.userId, orderId: g.orderId, startsAt: now, endsAt, isLifetime: false, source: g.source, note: g.note });
  return { ok: true, endsAt };
}

/** Cabut semua membership yang sedang aktif (termasuk lifetime): berakhir sekarang. */
export async function revokeMembership(userId: number): Promise<number> {
  const now = new Date();
  const m = schema.memberships;
  const rows = await db.update(m).set({ endsAt: now, isLifetime: false })
    .where(and(eq(m.userId, userId), lte(m.startsAt, now), or(eq(m.isLifetime, true), gt(m.endsAt, now), isNull(m.endsAt))))
    .returning({ id: m.id });
  return rows.length;
}
