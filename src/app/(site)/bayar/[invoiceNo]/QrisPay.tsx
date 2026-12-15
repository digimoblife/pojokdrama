"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Phase = "loading" | "ready" | "error";

/* Halaman bayar QRIS. Saweria menolak permintaan dari luar Indonesia (termasuk server kita), jadi QRIS dibuat oleh BROWSER
   pembeli lewat Worker Cloudflare: (1) minta token singkat ke server, (2) Worker membuat QRIS, (3) server menyimpan id donasi
   setelah memverifikasi tanda tangan Worker. Pelunasan dideteksi server lewat webhook Saweria; halaman ini hanya menanyakan
   status order ke server tiap 3 detik dan menghitung mundur. */
export function QrisPay({ invoiceNo, expiresAt, amount, workerUrl }: { invoiceNo: string; expiresAt: number; amount: number; workerUrl: string }) {
  const router = useRouter();
  const [left, setLeft] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [svg, setSvg] = useState("");
  const [msg, setMsg] = useState("");
  const started = useRef(false);

  useEffect(() => {
    let stop = false;
    const calc = () => setLeft(Math.max(0, Math.round((expiresAt - Date.now()) / 1000)));
    calc();
    const tick = setInterval(calc, 1000);

    const fail = (m: string) => { if (!stop) { setPhase("error"); setMsg(m); } };
    const show = async (qr: string) => {
      const QRCode = (await import("qrcode")).default;
      const s = await QRCode.toString(qr, { type: "svg", errorCorrectionLevel: "M", margin: 2, width: 280 });
      if (!stop) { setSvg(s); setPhase("ready"); }
    };
    const fromWorker = async (id: string) => {
      const r = await fetch(`${workerUrl}/qris/${id}`, { cache: "no-store" });
      const d = await r.json().catch(() => null) as { state?: string; qrString?: string; amount?: number } | null;
      if (d?.state === "pending" && d.qrString && d.amount === amount) return show(d.qrString);
      if (d?.state === "paid") return; // lunas: polling status server akan mengalihkan halaman
      fail("QRIS tidak dapat dimuat. Muat ulang halaman, atau pilih paket lagi bila sudah kedaluwarsa.");
    };
    const create = async () => {
      const t = await fetch(`/api/orders/qris?inv=${encodeURIComponent(invoiceNo)}`, { cache: "no-store" });
      const tk = await t.json().catch(() => null) as { token?: string; workerUrl?: string; error?: string } | null;
      if (!t.ok || !tk?.token) return fail(tk?.error === "already_created" ? "QRIS sudah dibuat. Muat ulang halaman." : "Pembayaran belum bisa dimulai. Coba lagi sebentar lagi.");
      const w = await fetch(`${workerUrl}/qris`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: tk.token }) });
      const q = await w.json().catch(() => null) as { id?: string; qrString?: string; att?: string; error?: string } | null;
      if (!w.ok || !q?.id || !q.qrString || !q.att) {
        return fail(w.status === 422 || w.status === 502
          ? "Saweria menolak pembuatan QRIS. QRIS hanya dapat dibuat dari Indonesia tanpa VPN. Matikan VPN lalu muat ulang."
          : "Gagal membuat QRIS. Coba lagi sebentar lagi.");
      }
      const b = await fetch("/api/orders/qris", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ inv: invoiceNo, id: q.id, att: q.att }) });
      const bd = await b.json().catch(() => null) as { qrisId?: string } | null;
      if (!b.ok || !bd?.qrisId) return fail("Gagal menyimpan pembayaran. Muat ulang halaman.");
      // Bila tab lain sudah membuat QRIS lebih dulu, pakai QRIS yang tersimpan di server.
      return bd.qrisId === q.id ? show(q.qrString) : fromWorker(bd.qrisId);
    };

    const poll = async () => {
      if (stop) return;
      try {
        const r = await fetch(`/api/orders/status?inv=${encodeURIComponent(invoiceNo)}`, { cache: "no-store" });
        const d = await r.json().catch(() => null) as { status?: string; qrisId?: string | null } | null;
        if (d?.status === "paid") { stop = true; window.dispatchEvent(new Event("pd:me")); router.push("/akun/transaksi"); return; }
        if (d?.status && d.status !== "pending") { stop = true; router.refresh(); return; }
        if (d?.status === "pending" && !started.current) {
          started.current = true;
          (d.qrisId ? fromWorker(d.qrisId) : create()).catch(() => fail("Jaringan bermasalah. Muat ulang halaman."));
        }
      } catch { /* jaringan putus sebentar: coba lagi */ }
      if (!stop) setTimeout(poll, 3000);
    };
    poll();
    return () => { stop = true; clearInterval(tick); };
  }, [invoiceNo, expiresAt, amount, workerUrl, router]);

  const mm = left === null ? "" : String(Math.floor(left / 60)).padStart(2, "0"), ss = left === null ? "" : String(left % 60).padStart(2, "0");
  return (
    <>
      {phase === "ready" && <div style={{ background: "#fff", borderRadius: 12, padding: 8, margin: "14px auto", width: 296, lineHeight: 0 }} role="img" aria-label="Kode QRIS" dangerouslySetInnerHTML={{ __html: svg }} />}
      {phase === "loading" && <p className="mu" style={{ margin: "20px 0" }} aria-live="polite">Membuat QRIS...</p>}
      {phase === "error" && <p className="mu" style={{ margin: "20px 0" }} role="alert">{msg}</p>}
      <p className="mu" style={{ fontSize: 13 }}>Buka aplikasi e-wallet atau mobile banking, pilih Scan QRIS, lalu bayar sesuai nominal.</p>
      {left !== null && <p className="mu" style={{ textAlign: "center", marginTop: 12 }} aria-live="polite">{left > 0 ? <>Berlaku <b>{mm}:{ss}</b>. Halaman ini otomatis berpindah setelah pembayaran diterima.</> : "Waktu habis. Memeriksa status terakhir..."}</p>}
    </>
  );
}
