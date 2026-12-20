"use client";
import { useSyncExternalStore } from "react";
import type { Promo } from "@/lib/pricing";
import type { PopupPayload } from "@/lib/popup-core";

/* Satu sumber status pengguna (/api/me tanpa ?title) untuk semua komponen klien di halaman.
   Sebelumnya Nav, PromoStrip, PromoPopup, dan EpisodeList masing-masing mengambil /api/me sendiri.
   Nav yang memicu muat ulang (pindah halaman, tab aktif lagi, event "pd:me"); komponen lain cukup useMe(). */

export type Me = {
  user: { name: string; email: string; premium: boolean; lifetime: boolean; premiumUntil: string | null } | null;
  role: "guest" | "free" | "premium";
  ticketUnread?: number;
  promo?: Promo | null;
  popup?: PopupPayload | null;
};

let data: Me | null = null;
let inflight: Promise<Me | null> | null = null;
const subs = new Set<() => void>();

/** Ambil ulang /api/me. Permintaan yang sedang berjalan dipakai bersama, jadi pemanggilan beruntun hanya satu request. */
export function refreshMe(): Promise<Me | null> {
  if (inflight) return inflight;
  inflight = fetch("/api/me", { cache: "no-store" })
    .then((r) => (r.ok ? (r.json() as Promise<Me>) : null))
    .catch(() => null)
    .then((d) => {
      inflight = null;
      // Gagal mengambil: pertahankan data terakhir supaya navigasi tidak berkedip ke status tamu.
      if (d) { data = d; subs.forEach((f) => f()); }
      return data;
    });
  return inflight;
}

/** Data yang sudah ada, atau ambil bila belum pernah dimuat. */
export function loadMe(): Promise<Me | null> {
  return data ? Promise.resolve(data) : refreshMe();
}

function subscribe(f: () => void) {
  subs.add(f);
  return () => { subs.delete(f); };
}

/** Status pengguna terakhir; null sebelum respons pertama datang (dan selalu null saat render server/hidrasi). */
export function useMe(): Me | null {
  return useSyncExternalStore(subscribe, () => data, () => null);
}
