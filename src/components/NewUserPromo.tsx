"use client";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "./Icon";
import type { Promo } from "@/lib/pricing";
import { useMe } from "@/lib/me-client";

/* Promo harga pengguna baru. Halaman publik di-cache, jadi PromoStrip memakai /api/me (lib/me-client) untuk tahu siapa yang berhak melihatnya.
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

/** Bar promo di beranda. Hanya tampil untuk tamu dan pengguna yang belum pernah membeli; bisa ditutup.
    Melayang di bawah layar (position: fixed), bukan disisipkan di antara konten: datanya baru ada setelah /api/me,
    dan menyisipkannya di alur halaman menggeser semua baris di bawahnya (CLS). */
export function PromoStrip() {
  const promo = useMe()?.promo ?? null;
  const [closed, setClosed] = useState(() => {
    if (typeof window === "undefined") return false;
    try { return !!localStorage.getItem(DISMISS); } catch { return false; }
  });
  if (!promo || closed) return null;
  const close = () => { setClosed(true); try { localStorage.setItem(DISMISS, "1"); } catch {} };
  return (
    <div className="promostrip" role="note">
      <Icon name="crown" />
      <span className="t"><b>Pengguna baru:</b> {promo.items.length > 1 ? <>harga spesial mulai <b>{rp(promo.from)}</b></> : <>{promo.name} cuma <b>{rp(promo.amount)}</b> <s>{rp(promo.listPrice)}</s></>} untuk pembelian pertama.</span>
      <Link className="btn pre" href="/harga#pengguna-baru">Lihat harga</Link>
      <button className="promox" type="button" onClick={close} aria-label="Tutup">×</button>
    </div>
  );
}
