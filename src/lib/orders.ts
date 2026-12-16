import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, gt, inArray, isNull, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { SITE_URL } from "./config";
import { track } from "./analytics";
import { grantMembership } from "./membership";
import { priceFor, type Priced } from "./pricing";
import { credOf, envOf, getPaymentMode } from "./payment-config";
import { createInvoice, getInvoice, POKETO_MIN_AMOUNT, type PoketoInvoice, type WebhookEvent } from "./poketo";
import { makeQrisToken, SAWERIA_MIN_AMOUNT, SAWERIA_PATH, SAWERIA_TTL_MIN, validQrisId, verifyAttestation, workerCfg, type SaweriaHook } from "./saweria";
import { getProvider, loadSaweria } from "./saweria-config";
import type { User } from "./user-auth";

const INVOICE_TTL_MIN = 24 * 60; // PRD 4.3: order pending kedaluwarsa 24 jam

/** Pengguna baru = belum pernah punya order lunas (atau yang di-refund). Pemberian premium manual dari admin tidak dihitung. */
export async function isNewBuyer(userId: number): Promise<boolean> {
  const o = schema.orders;
  const [r] = await db.select({ id: o.id }).from(o).where(and(eq(o.userId, userId), inArray(o.status, ["paid", "refunded"]))).limit(1);
  return !r;
}

export type CreateResult = { ok: true; paymentUrl: string; invoiceNo: string } | { error: string };

/** PRD 4.3 langkah 1-2: order `pending` + tagihan di gateway. Order pending yang masih berlaku dipakai ulang. */
export async function createOrder(user: User, planCode: string): Promise<CreateResult> {
  const [plan] = await db.select().from(schema.plans).where(and(eq(schema.plans.code, planCode), eq(schema.plans.isActive, true))).limit(1);
  if (!plan) return { error: "Paket tidak ditemukan." };
  if (user.premium.active && user.premium.lifetime) return { error: "Akunmu sudah Premium Lifetime." };
  const provider = await getProvider();
  const min = provider === "saweria" ? SAWERIA_MIN_AMOUNT : POKETO_MIN_AMOUNT;
  const pr = priceFor(plan, await isNewBuyer(user.id));
  if (pr.amount < min) return { error: `Pembayaran minimal Rp ${min.toLocaleString("id-ID")}. Harga paket ini di bawah batas gateway.` };

  const mode = await getPaymentMode();
  const o = schema.orders;
  const [open] = await db.select().from(o)
    .where(and(eq(o.userId, user.id), eq(o.planId, plan.id), eq(o.amount, pr.amount), eq(o.status, "pending"), gt(o.expiresAt, new Date())))
    .limit(1);
  // Order QRIS Saweria yang masih berlaku dipakai ulang (QRIS-nya dibuat browser di halaman bayar; pelunasan lewat webhook).
  if (open?.paymentUrl && isSaweria(open)) return { ok: true, paymentUrl: open.paymentUrl, invoiceNo: open.invoiceNo };
  if (open?.paymentUrl && open.gatewayRef) {
    // Pakai ulang hanya bila Poketo masih menganggap invoice itu pending (bisa saja sudah kedaluwarsa sebelum webhook tiba).
    const live = await getInvoice(await credOf(mode), open.gatewayRef).catch(() => null);
    if (live?.status === "pending") return { ok: true, paymentUrl: open.paymentUrl, invoiceNo: open.invoiceNo };
    if (live?.status === "paid") return { error: "Pembayaran sebelumnya sudah diterima dan sedang diproses. Tunggu sebentar lalu muat ulang." };
    if (live?.status === "expired") await db.update(o).set({ status: "expired" }).where(and(eq(o.id, open.id), eq(o.status, "pending")));
    else if (live?.status === "cancelled") await db.update(o).set({ status: "failed" }).where(and(eq(o.id, open.id), eq(o.status, "pending")));
  }

  const invoiceNo = `PD-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${randomBytes(4).toString("hex").toUpperCase()}`;
  // Satu tagihan promo pending per pengguna: yang lain dibatalkan agar promo tidak bisa dibayar dua kali.
  if (pr.kind === "new_user") await db.update(o).set({ status: "failed" }).where(and(eq(o.userId, user.id), eq(o.status, "pending"), eq(o.priceKind, "new_user"), ne(o.planId, plan.id)));
  if (provider === "saweria") return createSaweriaOrder(user, plan, invoiceNo, pr);
  const expiresAt = new Date(Date.now() + INVOICE_TTL_MIN * 60e3);
  const [row] = await db.insert(o).values({ invoiceNo, userId: user.id, planId: plan.id, amount: pr.amount, priceKind: pr.kind, listPrice: pr.listPrice, status: "pending", expiresAt }).returning({ id: o.id });
  try {
    const inv = await createInvoice(await credOf(mode), {
      referenceId: invoiceNo, amount: pr.amount, title: plan.name,
      description: `PojokDrama ${plan.name}`, customer: { name: user.name, email: user.email },
      expiresInMinutes: INVOICE_TTL_MIN, redirectUrl: `${SITE_URL}/akun/transaksi`,
      metadata: { orderId: row.id, userId: user.id, plan: plan.code, mode, priceKind: pr.kind },
    });
    await db.update(o).set({ gatewayRef: inv.id, paymentUrl: inv.paymentUrl }).where(eq(o.id, row.id));
    await track({ type: "checkout_start", path: "/harga", value: pr.amount });
    return { ok: true, paymentUrl: inv.paymentUrl, invoiceNo };
  } catch (e) {
    await db.update(o).set({ status: "failed" }).where(eq(o.id, row.id));
    console.error("[poketo] createInvoice gagal", invoiceNo, e);
    return { error: "Gagal membuat tagihan. Coba lagi sebentar lagi." };
  }
}

/** Hasil pemrosesan webhook, dicatat di webhook_logs.result. */
export type Settled = "paid" | "already_paid" | "expired" | "failed" | "refunded" | "ignored" | `rejected:${string}`;

/** PRD 4.3 langkah 4-5. Idempoten: hanya satu pemanggil yang berhasil mengubah order menjadi `paid`. */
export async function applyEvent(ev: WebhookEvent): Promise<Settled> {
  const inv: PoketoInvoice = ev.data;
  if (!inv?.referenceId) return "ignored";
  // Hanya event dari mode yang sedang aktif yang diproses: pembayaran simulasi sandbox tidak boleh memberi premium di production.
  if (ev.environment !== envOf(await getPaymentMode())) return "rejected:environment";

  const o = schema.orders;
  const [order] = await db.select().from(o).where(eq(o.invoiceNo, inv.referenceId)).limit(1);
  if (!order) return "rejected:order_not_found";
  if (order.gatewayRef && order.gatewayRef !== inv.id) return "rejected:invoice_mismatch";
  if (order.amount !== inv.amount) return "rejected:amount_mismatch";

  if (ev.type === "invoice.paid") {
    // Poketo: invoice kedaluwarsa/batal yang tetap dibayar menjadi paid, jadi semua status non-paid boleh diklaim.
    return settlePaid(order, inv.paidAt ? new Date(inv.paidAt) : new Date(), inv.paymentMethod ?? order.method);
  }
  const to = ev.type === "invoice.expired" ? "expired" : ev.type === "invoice.cancelled" ? "failed" : ev.type === "invoice.refunded" ? "refunded" : null;
  if (!to) return "ignored";
  // Kedaluwarsa/batal hanya berlaku untuk order yang belum dibayar; refund hanya untuk yang sudah dibayar.
  const from = to === "refunded" ? ["paid" as const] : ["pending" as const];
  await db.update(o).set({ status: to }).where(and(eq(o.id, order.id), inArray(o.status, from)));
  return to;
}

type Order = typeof schema.orders.$inferSelect;
const isSaweria = (o: Pick<Order, "paymentUrl">) => !!o.paymentUrl?.startsWith(SAWERIA_PATH);

/** Tandai order lunas dan beri membership. Idempoten: hanya satu pemanggil yang berhasil mengklaim order. */
async function settlePaid(order: Order, paidAt: Date, method: string | null): Promise<Settled> {
  const o = schema.orders;
  const [claimed] = await db.update(o)
    .set({ status: "paid", paidAt, method: method ?? order.method })
    .where(and(eq(o.id, order.id), inArray(o.status, ["pending", "expired", "failed"])))
    .returning({ id: o.id });
  if (!claimed) return order.status === "paid" ? "already_paid" : `rejected:status_${order.status}`;
  const [plan] = await db.select().from(schema.plans).where(eq(schema.plans.id, order.planId)).limit(1);
  try {
    const g = await grantMembership({ userId: order.userId, days: plan.isLifetime ? null : plan.durationDays, source: "order", orderId: order.id, note: `${plan.name} (${order.invoiceNo})` });
    if ("error" in g) console.warn("[pay] order lunas tetapi membership ditolak, perlu refund manual:", order.invoiceNo, g.error);
  } catch (e) {
    // Kembalikan klaim supaya percobaan ulang (webhook 5xx atau polling berikutnya) bisa memprosesnya lagi.
    await db.update(o).set({ status: order.status, paidAt: null }).where(eq(o.id, order.id));
    throw e;
  }
  await track({ type: "purchase", value: order.amount, anonymous: true });
  return "paid";
}

async function createSaweriaOrder(user: User, plan: typeof schema.plans.$inferSelect, invoiceNo: string, pr: Priced): Promise<CreateResult> {
  const cfg = await loadSaweria();
  if (!cfg.username || !workerCfg()) return { error: "Pembayaran belum dikonfigurasi. Hubungi admin." };
  const o = schema.orders;
  const expiresAt = new Date(Date.now() + SAWERIA_TTL_MIN * 60e3);
  const paymentUrl = `${SAWERIA_PATH}${invoiceNo}`;
  // QRIS dibuat browser pembeli di halaman bayar (Saweria menolak IP luar Indonesia), jadi di sini hanya order pending.
  await db.insert(o).values({ invoiceNo, userId: user.id, planId: plan.id, amount: pr.amount, priceKind: pr.kind, listPrice: pr.listPrice, status: "pending", method: "QRIS", paymentUrl, expiresAt });
  await track({ type: "checkout_start", path: "/harga", value: pr.amount });
  return { ok: true, paymentUrl, invoiceNo };
}

export type SaweriaView =
  | { status: "paid" }
  | { status: "expired" | "failed" | "refunded" }
  | { status: "pending"; amount: number; expiresAt: Date; qrisId: string | null };

/** Status order QRIS Saweria milik `userId`, dari database saja. Pelunasan datang lewat webhook (`applySaweriaHook`). */
export async function saweriaOrderView(userId: number, invoiceNo: string): Promise<SaweriaView | null> {
  const o = schema.orders;
  const [order] = await db.select().from(o).where(and(eq(o.invoiceNo, invoiceNo), eq(o.userId, userId))).limit(1);
  if (!order || !isSaweria(order)) return null;
  if (order.status === "paid") return { status: "paid" };
  if (order.status !== "pending") return { status: order.status };
  const expiresAt = order.expiresAt ?? new Date(0);
  if (expiresAt <= new Date()) {
    await db.update(o).set({ status: "expired" }).where(and(eq(o.id, order.id), eq(o.status, "pending")));
    return { status: "expired" };
  }
  return { status: "pending", amount: order.amount, expiresAt, qrisId: order.gatewayRef };
}

export type QrisTicket = { workerUrl: string; token: string } | { error: string };

/** Token singkat agar browser pembeli boleh membuat QRIS untuk SATU order pending milik `userId` (nominal dan username dari server). */
export async function qrisTicket(user: User, invoiceNo: string): Promise<QrisTicket> {
  const w = workerCfg(), cfg = await loadSaweria();
  if (!w || !cfg.username) return { error: "not_configured" };
  const v = await saweriaOrderView(user.id, invoiceNo);
  if (!v || v.status !== "pending") return { error: "not_pending" };
  if (v.qrisId) return { error: "already_created" };
  return { workerUrl: w.url, token: makeQrisToken(w.secret, { inv: invoiceNo, amt: v.amount, u: cfg.username, m: `${user.email.slice(0, 150)} ${invoiceNo}` }) };
}

/** Simpan id donasi hasil pembuatan QRIS di browser setelah tanda tangan Worker terbukti. Hanya sekali per order. */
export async function bindQris(user: User, invoiceNo: string, id: string, att: string): Promise<{ qrisId: string } | { error: string }> {
  const w = workerCfg();
  if (!w || !validQrisId(id)) return { error: "bad_request" };
  const o = schema.orders;
  const [order] = await db.select().from(o).where(and(eq(o.invoiceNo, invoiceNo), eq(o.userId, user.id))).limit(1);
  if (!order || !isSaweria(order) || order.status !== "pending") return { error: "not_pending" };
  if (order.gatewayRef) return { qrisId: order.gatewayRef };
  if (!verifyAttestation(w.secret, invoiceNo, id, order.amount, att)) return { error: "bad_signature" };
  const [bound] = await db.update(o).set({ gatewayRef: id }).where(and(eq(o.id, order.id), isNull(o.gatewayRef))).returning({ ref: o.gatewayRef });
  if (bound) return { qrisId: id };
  const [again] = await db.select({ ref: o.gatewayRef }).from(o).where(eq(o.id, order.id)).limit(1);
  return again?.ref ? { qrisId: again.ref } : { error: "conflict" };
}

/** Webhook resmi Saweria (cadangan polling). Dicocokkan lewat id donasi yang disimpan saat QRIS dibuat. */
export async function applySaweriaHook(h: SaweriaHook): Promise<Settled> {
  const o = schema.orders;
  const [order] = await db.select().from(o).where(eq(o.gatewayRef, h.id)).limit(1);
  if (!order || !isSaweria(order)) return "rejected:order_not_found";
  if (order.amount !== h.amount_raw) return "rejected:amount_mismatch";
  const at = new Date(h.created_at);
  return settlePaid(order, Number.isNaN(at.getTime()) ? new Date() : at, "QRIS");
}
