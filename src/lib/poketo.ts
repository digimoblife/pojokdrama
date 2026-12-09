import "server-only";
import { createHmac } from "node:crypto";
import { safeEqual } from "./secrets";

/* Adapter Poketo (https://poketo.id/docs). Tanpa dependensi: cukup fetch + node:crypto.
   Antarmuka sengaja kecil (createInvoice, verifyWebhook) agar gateway bisa diganti (PRD 4.4). */

const BASE = "https://poketo.id/api/v1";
/** Batas bawah nominal invoice Poketo (Rp). */
export const POKETO_MIN_AMOUNT = 10_000;
const MAX_SKEW_S = 5 * 60;

/** Kredensial satu environment. Sandbox memakai sk_test_, live memakai sk_live_. */
export type Cred = { apiKey: string };
export type Env = "sandbox" | "live";

export type PoketoInvoice = {
  id: string; referenceId: string | null; environment: "sandbox" | "live";
  status: "pending" | "paid" | "expired" | "cancelled" | "refunded";
  amount: number; paymentMethod: string | null; paymentUrl: string; expiresAt: string | null; paidAt: string | null;
};

export class PoketoError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

async function call<T>(cred: Cred, path: string, init: RequestInit & { idempotencyKey?: string } = {}): Promise<T> {
  const res = await fetch(BASE + path, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
    headers: {
      authorization: `Bearer ${cred.apiKey}`,
      "content-type": "application/json",
      ...(init.idempotencyKey ? { "idempotency-key": init.idempotencyKey } : {}),
    },
  });
  const body = await res.json().catch(() => null) as { data?: T; error?: { code: string; message: string } } | null;
  if (!res.ok || !body?.data) throw new PoketoError(res.status, body?.error?.code ?? "unknown", body?.error?.message ?? `Poketo ${res.status}`);
  return body.data;
}

export type CreateInvoice = {
  referenceId: string; amount: number; title: string; description?: string;
  customer: { name: string; email: string }; expiresInMinutes: number; redirectUrl: string;
  metadata?: Record<string, string | number | boolean | null>;
};

/** `referenceId` idempoten: membuat ulang dengan id sama mengembalikan invoice pertama. */
export const createInvoice = (cred: Cred, p: CreateInvoice) =>
  call<PoketoInvoice>(cred, "/invoices", { method: "POST", body: JSON.stringify(p), idempotencyKey: p.referenceId });

export const getInvoice = (cred: Cred, idOrRef: string) => call<PoketoInvoice>(cred, `/invoices/${encodeURIComponent(idOrRef)}`);

/** Uji kunci API: daftar metode bayar hanya butuh kunci yang valid. */
export const pingKey = (cred: Cred) => call<unknown>(cred, `/payment-methods?amount=${POKETO_MIN_AMOUNT}`);

export type WebhookEvent = {
  id: string; object: "event"; type: string; environment: "sandbox" | "live"; createdAt: string; data: PoketoInvoice;
};

/** Verifikasi `Poketo-Signature` (t=<unix>,v1=<hex>) atas "<t>.<raw body>" dengan salah satu secret yang diberikan.
    Event hanya sah bila dia ditandatangani secret milik environment yang sama dengan isi event. */
export function verifyWebhook(rawBody: string, header: string | null, secrets: { env: Env; secret: string }[], now = Date.now()): WebhookEvent {
  const parts = Object.fromEntries((header ?? "").split(",").map((s) => s.trim().split("=", 2) as [string, string]));
  const t = Number(parts.t), v1 = parts.v1;
  if (!Number.isFinite(t) || !v1) throw new Error("signature_malformed");
  if (Math.abs(now / 1000 - t) > MAX_SKEW_S) throw new Error("signature_stale");
  const signed = secrets.find(({ secret }) => safeEqual(createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex"), v1));
  if (!signed) throw new Error("signature_mismatch");
  const ev = JSON.parse(rawBody) as WebhookEvent;
  if (ev.environment !== signed.env) throw new Error("signature_environment");
  return ev;
}
