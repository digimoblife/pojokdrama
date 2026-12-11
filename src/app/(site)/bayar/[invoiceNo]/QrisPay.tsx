"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/* Menunggu pembayaran QRIS: menanyakan status ke server tiap 3 detik (server yang bertanya ke Saweria) dan menghitung mundur. */
export function QrisPay({ invoiceNo, expiresAt }: { invoiceNo: string; expiresAt: number }) {
  const router = useRouter();
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    let stop = false;
    const calc = () => setLeft(Math.max(0, Math.round((expiresAt - Date.now()) / 1000)));
    calc();
    const tick = setInterval(calc, 1000);
    const poll = async () => {
      if (stop) return;
      try {
        const r = await fetch(`/api/orders/status?inv=${encodeURIComponent(invoiceNo)}`, { cache: "no-store" });
        const d = await r.json().catch(() => null) as { status?: string } | null;
        if (d?.status === "paid") { stop = true; window.dispatchEvent(new Event("pd:me")); router.push("/akun/transaksi"); return; }
        if (d?.status && d.status !== "pending") { stop = true; router.refresh(); return; }
      } catch { /* jaringan putus sebentar: coba lagi */ }
      if (!stop) setTimeout(poll, 3000);
    };
    const first = setTimeout(poll, 3000);
    return () => { stop = true; clearInterval(tick); clearTimeout(first); };
  }, [invoiceNo, expiresAt, router]);

  if (left === null) return null;
  const mm = String(Math.floor(left / 60)).padStart(2, "0"), ss = String(left % 60).padStart(2, "0");
  return <p className="mu" style={{ textAlign: "center", marginTop: 12 }} aria-live="polite">{left > 0 ? <>Berlaku <b>{mm}:{ss}</b>. Halaman ini otomatis berpindah setelah pembayaran diterima.</> : "Waktu habis. Memeriksa status terakhir..."}</p>;
}
