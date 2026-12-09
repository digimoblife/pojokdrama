import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, gt, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { SITE_URL } from "./config";
import { track } from "./analytics";
import { grantMembership } from "./membership";
import { credOf, envOf, getPaymentMode } from "./payment-config";
import { createInvoice, getInvoice, POKETO_MIN_AMOUNT, type PoketoInvoice, type WebhookEvent } from "./poketo";
import type { User } from "./user-auth";

const INVOICE_TTL_MIN = 24 * 60; // PRD 4.3: order pending kedaluwarsa 24 jam

export type CreateResult = { ok: true; paymentUrl: string; invoiceNo: string } | { error: string };

/** PRD 4.3 langkah 1-2: order `pending` + tagihan di gateway. Order pending yang masih berlaku dipakai ulang. */
export async function createOrder(user: User, planCode: string): Promise<CreateResult> {
  const [plan] = await db.select().from(schema.plans).where(and(eq(schema.plans.code, planCode), eq(schema.plans.isActive, true))).limit(1);
  if (!plan) return { error: "Paket tidak ditemukan." };
  if (user.premium.active && user.premium.lifetime) return { error: "Akunmu sudah Premium Lifetime." };
  if (plan.price < POKETO_MIN_AMOUNT) return { error: `Pembayaran minimal Rp ${POKETO_MIN_AMOUNT.toLocaleString("id-ID")}. Harga paket ini di bawah batas gateway.` };

  const mode = await getPaymentMode();
  const o = schema.orders;
  const [open] = await db.select().from(o)
    .where(and(eq(o.userId, user.id), eq(o.planId, plan.id), eq(o.amount, plan.price), eq(o.status, "pending"), gt(o.expiresAt, new Date())))
    .limit(1);
  if (open?.paymentUrl && open.gatewayRef) {
    // Pakai ulang hanya bila Poketo masih menganggap invoice itu pending (bisa saja sudah kedaluwarsa sebelum webhook tiba).
    const live = await getInvoice(await credOf(mode), open.gatewayRef).catch(() => null);
    if (live?.status === "pending") return { ok: true, paymentUrl: open.paymentUrl, invoiceNo: open.invoiceNo };
    if (live?.status === "paid") return { error: "Pembayaran sebelumnya sudah diterima dan sedang diproses. Tunggu sebentar lalu muat ulang." };
    if (live?.status === "expired") await db.update(o).set({ status: "expired" }).where(and(eq(o.id, open.id), eq(o.status, "pending")));
    else if (live?.status === "cancelled") await db.update(o).set({ status: "failed" }).where(and(eq(o.id, open.id), eq(o.status, "pending")));
  }

  const invoiceNo = `PD-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${randomBytes(4).toString("hex").toUpperCase()}`;
  const expiresAt = new Date(Date.now() + INVOICE_TTL_MIN * 60e3);
  const [row] = await db.insert(o).values({ invoiceNo, userId: user.id, planId: plan.id, amount: plan.price, status: "pending", expiresAt }).returning({ id: o.id });
  try {
    const inv = await createInvoice(await credOf(mode), {
      referenceId: invoiceNo, amount: plan.price, title: plan.name,
      description: `PojokDrama ${plan.name}`, customer: { name: user.name, email: user.email },
      expiresInMinutes: INVOICE_TTL_MIN, redirectUrl: `${SITE_URL}/akun/transaksi`,
      metadata: { orderId: row.id, userId: user.id, plan: plan.code, mode },
    });
    await db.update(o).set({ gatewayRef: inv.id, paymentUrl: inv.paymentUrl }).where(eq(o.id, row.id));
    await track({ type: "checkout_start", path: "/harga", value: plan.price });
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
    const [claimed] = await db.update(o)
      .set({ status: "paid", paidAt: inv.paidAt ? new Date(inv.paidAt) : new Date(), method: inv.paymentMethod ?? order.method })
      .where(and(eq(o.id, order.id), inArray(o.status, ["pending", "expired", "failed"])))
      .returning({ id: o.id });
    if (!claimed) return order.status === "paid" ? "already_paid" : `rejected:status_${order.status}`;
    const [plan] = await db.select().from(schema.plans).where(eq(schema.plans.id, order.planId)).limit(1);
    try {
      const g = await grantMembership({ userId: order.userId, days: plan.isLifetime ? null : plan.durationDays, source: "order", orderId: order.id, note: `${plan.name} (${order.invoiceNo})` });
      if ("error" in g) console.warn("[poketo] order lunas tetapi membership ditolak, perlu refund manual:", order.invoiceNo, g.error);
    } catch (e) {
      // Kembalikan klaim supaya percobaan ulang Poketo (5xx) bisa memprosesnya lagi.
      await db.update(o).set({ status: "pending", paidAt: null }).where(eq(o.id, order.id));
      throw e;
    }
    await track({ type: "purchase", value: order.amount, anonymous: true });
    return "paid";
  }
  const to = ev.type === "invoice.expired" ? "expired" : ev.type === "invoice.cancelled" ? "failed" : ev.type === "invoice.refunded" ? "refunded" : null;
  if (!to) return "ignored";
  // Kedaluwarsa/batal hanya berlaku untuk order yang belum dibayar; refund hanya untuk yang sudah dibayar.
  const from = to === "refunded" ? ["paid" as const] : ["pending" as const];
  await db.update(o).set({ status: to }).where(and(eq(o.id, order.id), inArray(o.status, from)));
  return to;
}
