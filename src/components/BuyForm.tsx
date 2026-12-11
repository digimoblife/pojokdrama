"use client";
import { useRouter } from "next/navigation";
import { buyPlan } from "@/app/(site)/harga/actions";
import { openCheckout } from "./poketo-checkout";

/* Tombol beli paket. Dengan JavaScript: halaman bayar Poketo dibuka sebagai pop-up di situs ini, sehingga saat tagihan
   kedaluwarsa atau dibatalkan pembeli otomatis dikembalikan ke PojokDrama (halaman bayar Poketo sendiri tidak bisa
   mengarahkan balik). Tanpa JavaScript, atau bila skrip Poketo gagal dimuat: pengalihan penuh lewat server action. */

export function BuyForm({ plan, className, label, disabled, title }: { plan: string; className: string; label: string; disabled?: boolean; title?: string }) {
  const router = useRouter();
  const back = (msg: string) => router.push(`/harga?err=${encodeURIComponent(msg)}`);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const btn = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    const done = () => { btn?.classList.remove("fx-loading"); btn?.removeAttribute("aria-busy"); };
    try {
      const res = await fetch("/api/orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan }) });
      if (res.status === 401) { router.push("/masuk?next=/harga"); return; }
      const d = await res.json().catch(() => null) as { paymentUrl?: string; error?: string } | null;
      if (!res.ok || !d?.paymentUrl) { back(d?.error ?? "Gagal membuat tagihan. Coba lagi sebentar lagi."); return; }
      if (d.paymentUrl.startsWith("/")) { router.push(d.paymentUrl); return; } // QRIS Saweria: halaman bayar di situs ini
      await openCheckout(d.paymentUrl, {
        onPaid: () => { window.dispatchEvent(new Event("pd:me")); router.push("/akun/transaksi"); },
        onEnded: (st) => back(st === "expired" ? "Tagihan kedaluwarsa. Pilih paket lagi untuk membuat tagihan baru." : "Tagihan dibatalkan. Pilih paket lagi bila ingin melanjutkan."),
        // Ditutup tanpa selesai: pembayaran bisa saja sudah masuk, jadi segarkan status premium.
        onClose: () => { window.dispatchEvent(new Event("pd:me")); router.refresh(); },
      });
    } catch {
      back("Gagal membuat tagihan. Coba lagi sebentar lagi.");
    } finally { done(); }
  }

  return (
    <form action={buyPlan} onSubmit={onSubmit}>
      <input type="hidden" name="plan" value={plan} />
      <button className={className} type="submit" disabled={disabled} title={title}>{label}</button>
    </form>
  );
}
