"use client";
import { useRouter } from "next/navigation";
import { openCheckout } from "./poketo-checkout";

/* "Lanjut bayar" di riwayat transaksi: membuka tagihan yang sama sebagai pop-up (tanpa JS tetap tautan biasa). */
export function PayLink({ url }: { url: string }) {
  const router = useRouter();
  const refresh = () => { window.dispatchEvent(new Event("pd:me")); router.refresh(); };
  return (
    <a className="btn pri" href={url} onClick={(e) => {
      if (url.startsWith("/")) return; // halaman bayar di situs ini (QRIS Saweria): tautan biasa
      e.preventDefault();
      void openCheckout(url, { onPaid: () => { refresh(); router.push("/akun/transaksi"); }, onEnded: refresh, onClose: refresh });
    }}>Lanjut bayar</a>
  );
}
