"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/* Analitik first-party (PRD 10.3): kirim tayangan halaman lewat sendBeacon ke /api/e, tanpa cookie.
   Kunjungan pertama membawa document.referrer; perpindahan halaman di dalam situs ditandai internal. */

function send(body: Record<string, string>) {
  const data = JSON.stringify(body);
  try {
    if (navigator.sendBeacon?.("/api/e", new Blob([data], { type: "text/plain" }))) return;
  } catch { /* lanjut ke fetch */ }
  fetch("/api/e", { method: "POST", body: data, keepalive: true, headers: { "content-type": "text/plain" } }).catch(() => {});
}

/* Lama halaman terlihat (tab aktif) per tayangan. Untuk pengguna yang login saja yang disimpan server;
   untuk tamu, server mengabaikannya tanpa menyentuh database. */
type View = { id: string; acc: number; since: number | null; sent: number };
const newId = () => (crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, "");
const seconds = (v: View) => Math.min(1800, Math.round(v.acc + (v.since ? (Date.now() - v.since) / 1000 : 0)));
function flush(v: View | null) {
  if (!v) return;
  const s = seconds(v);
  if (s > v.sent) { v.sent = s; send({ t: "dur", id: v.id, s: String(s) }); }
}

export function Track() {
  const pathname = usePathname();
  const prev = useRef<string | null>(null);
  const view = useRef<View | null>(null);

  useEffect(() => {
    const p = location.pathname;
    if (prev.current === p) return;
    const r = prev.current === null ? document.referrer : location.origin + prev.current;
    prev.current = p;
    flush(view.current);
    const v: View = { id: newId(), acc: 0, since: document.visibilityState === "visible" ? Date.now() : null, sent: 0 };
    view.current = v;
    send({ t: "pageview", p, r, q: location.search, id: v.id });
  }, [pathname]);

  useEffect(() => {
    const pause = () => { const v = view.current; if (v?.since) { v.acc += (Date.now() - v.since) / 1000; v.since = null; } flush(v); };
    const onVis = () => {
      const v = view.current;
      if (document.visibilityState === "hidden") pause();
      else if (v && !v.since) v.since = Date.now();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", pause);
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") flush(view.current); }, 30000);
    return () => { document.removeEventListener("visibilitychange", onVis); window.removeEventListener("pagehide", pause); window.clearInterval(timer); };
  }, []);

  useEffect(() => {
    // Klik menuju halaman Premium dari halaman lain (tombol Upgrade, mahkota, ajakan di pemutar).
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!a || location.pathname === "/harga") return;
      const href = a.getAttribute("href") ?? "";
      if (href === "/harga" || href.startsWith("/harga?") || href.startsWith("/harga#")) send({ t: "upgrade_click", p: location.pathname });
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);

  return null;
}
