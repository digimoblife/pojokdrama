/* Harga pengguna baru (murni, tanpa database agar mudah diuji).
   Aturan: harga khusus hanya untuk pembelian berbayar pertama. Perpanjangan dan pembelian berikutnya memakai harga normal. */

export type PlanPrice = { price: number; newUserPrice: number | null; isLifetime?: boolean };
export type Priced = { amount: number; kind: "normal" | "new_user"; listPrice: number };

/** Harga yang ditagihkan. Harga pengguna baru dipakai hanya bila ada, lebih murah dari harga normal, dan pembeli belum pernah membeli. */
export function priceFor(plan: PlanPrice, newBuyer: boolean): Priced {
  const n = plan.newUserPrice;
  if (newBuyer && n != null && n > 0 && n < plan.price) return { amount: n, kind: "new_user", listPrice: plan.price };
  return { amount: plan.price, kind: "normal", listPrice: plan.price };
}

export type PromoPlan = PlanPrice & { name: string; code: string; isActive?: boolean };
export type PromoItem = { code: string; name: string; amount: number; listPrice: number; savePct: number };
export type Promo = PromoItem & { from: number; items: PromoItem[] };

/** Semua paket yang punya harga pengguna baru, termasuk Lifetime. Paket pertama (hemat terbesar) jadi yang ditonjolkan; `from` = harga promo terendah. Null bila tidak ada promo. */
export function promoSummary(plans: PromoPlan[]): Promo | null {
  const c = plans.filter((p) => p.isActive !== false && priceFor(p, true).kind === "new_user")
    .map((p) => { const pr = priceFor(p, true); return { p, pr, pct: Math.round((1 - pr.amount / pr.listPrice) * 100) }; });
  if (!c.length) return null;
  const items = c.map((x) => ({ code: x.p.code, name: x.p.name, amount: x.pr.amount, listPrice: x.pr.listPrice, savePct: x.pct }));
  const best = [...items].sort((a, b) => b.savePct - a.savePct || a.amount - b.amount)[0];
  return { ...best, from: Math.min(...items.map((x) => x.amount)), items }; // items tetap berurut seperti daftar paket (durasi)
}
