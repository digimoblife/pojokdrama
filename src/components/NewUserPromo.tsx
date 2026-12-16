"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import type { Promo } from "@/lib/pricing";

/* Promo harga pengguna baru. Halaman publik di-cache, jadi PromoStrip menanyakan /api/me siapa yang berhak melihatnya.
   PromoCard dirender di /harga (dinamis) dengan status yang sudah diketahui server. */

export const rp = (n: number) => "Rp " + n.toLocaleString("id-ID");

export function PromoCard({ promo }: { promo: Promo }) {
  return (
    <section className="npromo" id="pengguna-baru" aria-labelledby="promo-h">
      <span className="badge b-pre"><Icon name="crown" />Khusus pengguna baru</span>
      <h2 id="promo-h">Pembelian pertama lebih hemat</h2>
      <ul className="npromo-i">
        {promo.items.map((x) => (
          <li key={x.code}>
            <b>{x.name}</b> <s>{rp(x.listPrice)}</s> <b className="npromo-now">{rp(x.amount)}</b> <span className="badge b-ok">Hemat {x.savePct}%</span>
          </li>
        ))}
      </ul>
      <ul className="npromo-l">
        <li><Icon name="check" />Berlaku untuk pembelian berbayar pertama di akunmu</li>
        <li><Icon name="check" />Perpanjangan memakai harga normal</li>
        <li><Icon name="check" />Tanpa langganan otomatis</li>
      </ul>
    </section>
  );
}

const DISMISS = "promo.strip.off";

/** Strip tipis di beranda. Hanya tampil untuk tamu dan pengguna yang belum pernah membeli; bisa ditutup. */
export function PromoStrip() {
  const [promo, setPromo] = useState<Promo | null>(null);
  useEffect(() => {
    try { if (localStorage.getItem(DISMISS)) return; } catch {}
    let live = true;
    fetch("/api/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => { if (live && d?.promo) setPromo(d.promo); }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (!promo) return null;
  const close = () => { setPromo(null); try { localStorage.setItem(DISMISS, "1"); } catch {} };
  return (
    <div className="promostrip" role="note">
      <Icon name="crown" />
      <span className="t"><b>Pengguna baru:</b> {promo.items.length > 1 ? <>harga spesial mulai <b>{rp(promo.from)}</b></> : <>{promo.name} cuma <b>{rp(promo.amount)}</b> <s>{rp(promo.listPrice)}</s></>} untuk pembelian pertama.</span>
      <Link className="btn pre" href="/harga#pengguna-baru">Lihat harga</Link>
      <button className="promox" type="button" onClick={close} aria-label="Tutup">×</button>
    </div>
  );
}
