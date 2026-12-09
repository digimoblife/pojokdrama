"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/* Dipasang di Riwayat Transaksi saat ada order yang menunggu pembayaran. Webhook gateway bisa tiba beberapa detik
   setelah pembeli kembali ke situs, jadi daftar dan lencana Premium di navigasi disegarkan tiap 4 detik (maksimal 2 menit). */
export function PendingRefresh() {
  const router = useRouter();
  useEffect(() => {
    let n = 0;
    const t = setInterval(() => {
      router.refresh();
      window.dispatchEvent(new Event("pd:me"));
      if (++n >= 30) clearInterval(t);
    }, 4000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}
