import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { saweriaOrderView } from "@/lib/orders";
import { requireUser } from "@/lib/user-auth";
import { QrisPay } from "./QrisPay";

export const metadata: Metadata = { title: "Bayar dengan QRIS", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function Bayar({ params }: { params: Promise<{ invoiceNo: string }> }) {
  const { invoiceNo } = await params;
  const u = await requireUser(`/bayar/${invoiceNo}`);
  const v = /^PD-\d{8}-[0-9A-F]{8}$/.test(invoiceNo) ? await saweriaOrderView(u.id, invoiceNo) : null;
  if (!v) redirect("/akun/transaksi");
  if (v.status === "paid") redirect("/akun/transaksi");

  if (v.status !== "pending") {
    return (
      <div className="ph" style={{ marginTop: 10 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800 }}>{v.status === "expired" ? "QRIS kedaluwarsa" : "Pembayaran tidak dapat dilanjutkan"}</h1>
        <p>Pilih paket lagi untuk membuat QRIS baru. Bila kamu sudah terlanjur membayar, tunggu beberapa menit lalu cek Riwayat Transaksi.</p>
        <div style={{ marginTop: 16, display: "flex", gap: 8, justifyContent: "center" }}>
          <Link className="btn pri" href="/harga">Lihat paket</Link><Link className="btn gh" href="/akun/transaksi">Riwayat transaksi</Link>
        </div>
      </div>
    );
  }

  const svg = v.qrString ? await QRCode.toString(v.qrString, { type: "svg", errorCorrectionLevel: "M", margin: 2, width: 280 }) : "";
  return (
    <div className="card" style={{ maxWidth: 420, margin: "10px auto", textAlign: "center" }}>
      <h1 style={{ fontSize: 20, fontWeight: 800 }}>Bayar dengan QRIS</h1>
      <p className="mu" style={{ margin: "4px 0 12px" }}>{invoiceNo}</p>
      <p style={{ fontSize: 26, fontWeight: 800 }}>Rp {v.amount.toLocaleString("id-ID")}</p>
      {svg ? (
        <div style={{ background: "#fff", borderRadius: 12, padding: 8, margin: "14px auto", width: 296, lineHeight: 0 }} role="img" aria-label="Kode QRIS" dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <p className="mu" style={{ margin: "20px 0" }}>QRIS belum bisa ditampilkan. <Link href={`/bayar/${invoiceNo}`}>Muat ulang</Link>.</p>
      )}
      <p className="mu" style={{ fontSize: 13 }}>Buka aplikasi e-wallet atau mobile banking, pilih Scan QRIS, lalu bayar sesuai nominal.</p>
      <QrisPay invoiceNo={invoiceNo} expiresAt={v.expiresAt.getTime()} />
    </div>
  );
}
