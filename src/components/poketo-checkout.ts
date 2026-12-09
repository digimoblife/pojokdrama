"use client";

/* Pembantu pop-up bayar Poketo, dipakai BuyForm (beli baru) dan PayLink (lanjut bayar dari riwayat transaksi). */

export type PoketoStatus = "pending" | "paid" | "expired" | "cancelled";
type PoketoApi = { checkout: { open: (url: string, o: { onStatus?: (e: { status: PoketoStatus }) => void; onClose?: () => void }) => { close: () => void } } };
declare global { interface Window { Poketo?: PoketoApi } }

const SCRIPT = "https://poketo.id/js/checkout.js";

function loadCheckout(): Promise<PoketoApi> {
  if (window.Poketo?.checkout) return Promise.resolve(window.Poketo);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT; s.async = true;
    s.onload = () => (window.Poketo?.checkout ? resolve(window.Poketo) : reject(new Error("checkout.js")));
    s.onerror = () => reject(new Error("checkout.js"));
    document.head.appendChild(s);
  });
}

/** Buka pop-up bayar. Bila skrip Poketo gagal dimuat, pindah penuh ke halaman bayar. */
export async function openCheckout(url: string, h: { onPaid: () => void; onEnded: (s: "expired" | "cancelled") => void; onClose: () => void }) {
  let api: PoketoApi;
  try { api = await loadCheckout(); } catch { window.location.assign(url); return; }
  let handle: { close: () => void } | null = null;
  handle = api.checkout.open(url, {
    onStatus: ({ status }) => {
      if (status === "paid") { handle?.close(); h.onPaid(); }
      else if (status === "expired" || status === "cancelled") { handle?.close(); h.onEnded(status); }
    },
    onClose: h.onClose,
  });
}
