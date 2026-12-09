import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** Cek ketersediaan URL video dari server kita (PRD 6.2): status 200/206 dan tipe video.
    Penjaga SSRF: hanya http/https, menolak alamat privat, loopback, link-local, dan CGNAT,
    serta tidak mengikuti redirect. Untuk admin saja. */

function isPrivate(ip: string): boolean {
  if (isIP(ip) === 6) {
    const l = ip.toLowerCase();
    return l === "::1" || l === "::" || l.startsWith("fc") || l.startsWith("fd") || l.startsWith("fe80") || l.startsWith("::ffff:127.") || l.startsWith("::ffff:10.") || l.startsWith("::ffff:192.168.");
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

export type CheckResult = { ok: boolean; message: string };

export async function checkVideoUrl(raw: string): Promise<CheckResult> {
  let u: URL;
  try { u = new URL(raw); } catch { return { ok: false, message: "URL tidak valid" }; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return { ok: false, message: "Protokol harus http atau https" };
  try {
    const addrs = await lookup(u.hostname, { all: true });
    if (!addrs.length || addrs.some((a) => isPrivate(a.address))) return { ok: false, message: "Alamat host privat atau tidak dapat dijangkau" };
  } catch {
    return { ok: false, message: "Host tidak ditemukan (DNS)" };
  }
  const attempt = async (method: "HEAD" | "GET") => {
    const res = await fetch(u, {
      method, redirect: "manual", signal: AbortSignal.timeout(8000),
      headers: method === "GET" ? { Range: "bytes=0-0" } : undefined,
    });
    res.body?.cancel().catch(() => {});
    return res;
  };
  try {
    let res = await attempt("HEAD");
    if (res.status === 405 || res.status === 501) res = await attempt("GET");
    if (res.status >= 300 && res.status < 400) return { ok: false, message: `Dialihkan (${res.status}), URL harus langsung ke berkas` };
    if (res.status !== 200 && res.status !== 206) return { ok: false, message: `${res.status} ${res.status === 404 ? "Tidak ditemukan" : "Gagal"}` };
    const ct = (res.headers.get("content-type") ?? "").toLowerCase();
    if (!ct.startsWith("video/") && !ct.startsWith("application/octet-stream")) return { ok: false, message: `Bukan video (${ct || "tipe tidak ada"})` };
    return { ok: true, message: "OK" };
  } catch (e) {
    const n = (e as Error).name;
    return { ok: false, message: n === "TimeoutError" ? "Waktu habis (8 detik)" : "Gagal terhubung" };
  }
}
