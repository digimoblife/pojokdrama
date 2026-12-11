import "server-only";
import { createHmac } from "node:crypto";
import { safeEqual } from "./secrets";

/* Adapter QRIS Saweria. Saweria TIDAK punya API pembayaran resmi: modul ini memakai endpoint yang sama dengan halaman
   donasi publik saweria.co/<username> (tanpa login). Bentuknya bisa berubah kapan saja tanpa pemberitahuan, jadi semua
   pemanggilan dibungkus timeout dan galat yang jelas, dan webhook resmi Saweria dipakai sebagai jalur cadangan. */

const FRONTEND = "https://saweria.co";
const BACKEND = "https://backend.saweria.co";
/** Batas bawah nominal donasi Saweria (Rp). */
export const SAWERIA_MIN_AMOUNT = 1_000;
/** Masa berlaku QRIS di sisi kita. Sengaja pendek: QRIS dinamis tidak boleh dianggap berlaku lama. */
export const SAWERIA_TTL_MIN = 15;
export const SAWERIA_PATH = "/bayar/";

const HEADERS = { "content-type": "application/json", accept: "application/json", origin: FRONTEND, referer: `${FRONTEND}/`, "user-agent": "Mozilla/5.0 (compatible; PojokDrama)" };

export class SaweriaError extends Error {
  constructor(public code: "not_found" | "rejected" | "unreachable" | "bad_response", message: string) { super(message); }
}

async function http(url: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(15_000), headers: { ...HEADERS, ...init.headers } });
  } catch {
    throw new SaweriaError("unreachable", "Saweria tidak dapat dihubungi.");
  }
}

/** Username Saweria: huruf, angka, titik, garis bawah, strip. Mencegah path aneh pada URL. */
export const validUsername = (u: string) => /^[A-Za-z0-9._-]{2,40}$/.test(u);

/** Ambil `userId` dari data halaman Saweria (`__NEXT_DATA__`). */
export function parseUserId(html: string): string | null {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  try {
    const id = (JSON.parse(m[1]) as { props?: { pageProps?: { data?: { id?: unknown } } } }).props?.pageProps?.data?.id;
    return typeof id === "string" && /^[0-9a-f-]{20,}$/i.test(id) ? id : null;
  } catch { return null; }
}

/** `userId` Saweria untuk satu username. Lempar `not_found` bila halaman tidak ada. */
export async function resolveUserId(username: string): Promise<string> {
  if (!validUsername(username)) throw new SaweriaError("not_found", "Username Saweria tidak valid.");
  const res = await http(`${FRONTEND}/${encodeURIComponent(username)}`, { headers: { accept: "text/html" } });
  if (res.status === 404) throw new SaweriaError("not_found", "Username Saweria tidak ditemukan.");
  if (!res.ok) throw new SaweriaError("bad_response", `Saweria membalas ${res.status}.`);
  const id = parseUserId(await res.text());
  if (!id) throw new SaweriaError("not_found", "Halaman Saweria tidak berisi data akun (username salah atau Saweria berubah).");
  return id;
}

export type Qris = { id: string; qrString: string; amount: number };

export type CreateQris = { username: string; amount: number; name: string; email: string; message: string };

/** Buat satu donasi QRIS (status PENDING) dan kembalikan string QR-nya. */
export async function createQris(p: CreateQris): Promise<Qris> {
  if (!Number.isInteger(p.amount) || p.amount < SAWERIA_MIN_AMOUNT) throw new SaweriaError("rejected", `Nominal minimal Rp ${SAWERIA_MIN_AMOUNT}.`);
  const userId = await resolveUserId(p.username);
  const res = await http(`${BACKEND}/donations/${userId}`, {
    method: "POST",
    body: JSON.stringify({
      agree: true, notUnderage: true, message: p.message, amount: p.amount, payment_type: "qris", vote: "", currency: "IDR",
      customer_info: { first_name: p.name, email: p.email, phone: "" },
    }),
  });
  const body = await res.json().catch(() => null) as { data?: { id?: unknown; qr_string?: unknown; amount_raw?: unknown } } | null;
  const d = body?.data;
  if (!res.ok) throw new SaweriaError("rejected", `Saweria menolak pembuatan QRIS (${res.status}).`);
  if (typeof d?.id !== "string" || typeof d.qr_string !== "string" || !d.qr_string) throw new SaweriaError("bad_response", "Balasan Saweria tidak berisi QRIS.");
  if (d.amount_raw !== p.amount) throw new SaweriaError("bad_response", "Nominal pada QRIS tidak sama dengan pesanan.");
  return { id: d.id, qrString: d.qr_string, amount: p.amount };
}

export type QrisState =
  | { state: "pending"; qrString: string; amount: number }
  | { state: "paid"; amount: number }
  | { state: "unknown" };

/** Bentuk jawaban `GET /donations/qris/<id>`. `qr_string` kosong berarti sudah dibayar (perilaku halaman donasi Saweria). */
export function interpretStatus(id: string, body: unknown): QrisState {
  const d = (body as { data?: { id?: unknown; qr_string?: unknown; amount_raw?: unknown } } | null)?.data;
  if (!d || d.id !== id || typeof d.qr_string !== "string" || typeof d.amount_raw !== "number") return { state: "unknown" };
  return d.qr_string === "" ? { state: "paid", amount: d.amount_raw } : { state: "pending", qrString: d.qr_string, amount: d.amount_raw };
}

/** Status QRIS. Galat jaringan atau id tidak dikenal TIDAK pernah dianggap lunas: hasilnya `unknown`. */
export async function checkQris(id: string): Promise<QrisState> {
  if (!/^[0-9a-f-]{20,}$/i.test(id)) return { state: "unknown" };
  try {
    const res = await http(`${BACKEND}/donations/qris/${id}`);
    if (!res.ok) return { state: "unknown" };
    return interpretStatus(id, await res.json().catch(() => null));
  } catch { return { state: "unknown" }; }
}

export type SaweriaHook = {
  version: string; created_at: string; id: string; amount_raw: number; cut: number;
  donator_name: string; donator_email: string; donator_is_user: boolean; message: string;
};

/** Verifikasi `Saweria-Callback-Signature`: HMAC-SHA256 (hex) atas version+id+amount_raw+donator_name+donator_email, kunci = stream key. */
export function verifyHook(rawBody: string, signature: string | null, streamKey: string): SaweriaHook {
  if (!signature) throw new Error("signature_missing");
  let b: SaweriaHook;
  try { b = JSON.parse(rawBody) as SaweriaHook; } catch { throw new Error("body_malformed"); }
  if (typeof b?.id !== "string" || typeof b.version !== "string" || typeof b.amount_raw !== "number") throw new Error("body_malformed");
  const msg = `${b.version}${b.id}${b.amount_raw}${b.donator_name ?? ""}${b.donator_email ?? ""}`;
  const want = createHmac("sha256", streamKey).update(msg).digest("hex");
  if (!safeEqual(want, signature.trim().toLowerCase())) throw new Error("signature_mismatch");
  return b;
}
