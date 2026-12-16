import "server-only";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { isNewBuyer } from "./orders";
import { promoSummary, type Promo } from "./pricing";

/** Ringkasan promo pengguna baru dari paket aktif, atau null bila tidak ada paket dengan harga pengguna baru. */
export async function loadPromo(): Promise<Promo | null> {
  const plans = await db.select().from(schema.plans).where(eq(schema.plans.isActive, true)).orderBy(asc(schema.plans.sort));
  return promoSummary(plans);
}

/** Promo untuk satu pengguna: tamu (null) dianggap calon pengguna baru; yang sudah pernah beli tidak mendapat promo. */
export async function promoFor(userId: number | null): Promise<Promo | null> {
  const p = await loadPromo();
  if (!p) return null;
  return userId === null || await isNewBuyer(userId) ? p : null;
}
