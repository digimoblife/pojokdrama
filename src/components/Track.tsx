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

export function Track() {
  const pathname = usePathname();
  const prev = useRef<string | null>(null);

  useEffect(() => {
    const p = location.pathname;
    if (prev.current === p) return;
    const r = prev.current === null ? document.referrer : location.origin + prev.current;
    prev.current = p;
    send({ t: "pageview", p, r, q: location.search });
  }, [pathname]);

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
