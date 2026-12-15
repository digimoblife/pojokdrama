import "server-only";
import { createHmac } from "node:crypto";
import { safeEqual } from "./secrets";

/* QRIS Saweria. Saweria TIDAK punya API pembayaran resmi dan menolak (403) permintaan dari luar Indonesia, termasuk dari
   server ini. Karena itu QRIS dibuat oleh BROWSER pembeli lewat Worker Cloudflare (qris-worker/), dan server hanya:
   (1) menerbitkan token singkat bertanda tangan untuk satu order, (2) memverifikasi tanda tangan hasil dari Worker, dan
   (3) menerima webhook resmi Saweria yang menandai order lunas. Rahasia bersama dengan Worker: QRIS_WORKER_SECRET. */

/** Batas bawah nominal donasi Saweria (Rp). */
export const SAWERIA_MIN_AMOUNT = 1_000;
/** Masa berlaku QRIS di sisi kita. Sengaja pendek: QRIS dinamis tidak boleh dianggap berlaku lama. */
export const SAWERIA_TTL_MIN = 15;
export const SAWERIA_PATH = "/bayar/";
/** Umur token pembuatan QRIS (detik). */
export const TOKEN_TTL_SEC = 120;

/** Alamat Worker dan rahasia bersama; null bila belum dikonfigurasi. */
export function workerCfg(): { url: string; secret: string } | null {
  const url = process.env.QRIS_WORKER_URL?.replace(/\/+$/, ""), secret = process.env.QRIS_WORKER_SECRET;
  return url && secret && secret.length >= 16 ? { url, secret } : null;
}

const b64u = (s: string) => Buffer.from(s, "utf8").toString("base64url");
const hmac = (secret: string, msg: string) => createHmac("sha256", secret).update(msg).digest("hex");

/** Token yang diterima Worker: `${base64url(JSON)}.${hex(HMAC(secret, "tok." + base64url))}`. Mengikat invoice, nominal, username, dan pesan. */
export function makeQrisToken(secret: string, t: { inv: string; amt: number; u: string; m: string }, nowSec = Math.floor(Date.now() / 1000)): string {
  const p = b64u(JSON.stringify({ ...t, exp: nowSec + TOKEN_TTL_SEC }));
  return `${p}.${hmac(secret, `tok.${p}`)}`;
}

/** Tanda tangan hasil dari Worker: membuktikan id donasi dibuat Worker untuk invoice dan nominal ini. */
export function verifyAttestation(secret: string, inv: string, id: string, amt: number, att: string): boolean {
  return typeof att === "string" && safeEqual(hmac(secret, `res.${inv}|${id}|${amt}`), att.trim().toLowerCase());
}

/** Username Saweria: huruf, angka, titik, garis bawah, strip. */
export const validUsername = (u: string) => /^[A-Za-z0-9._-]{2,40}$/.test(u);

/** Id donasi/QRIS Saweria: UUID. */
export const validQrisId = (id: string) => /^[0-9a-f-]{20,}$/i.test(id);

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
