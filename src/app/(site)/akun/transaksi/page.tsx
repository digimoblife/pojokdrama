import { PayLink } from "@/components/PayLink";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { PendingRefresh } from "@/components/PendingRefresh";
import { requireUser } from "@/lib/user-auth";

const STATUS = { paid: ["Berhasil", "b-ok"], pending: ["Menunggu pembayaran", "b-pk"], expired: ["Kedaluwarsa", "b-neu"], failed: ["Gagal", "b-bad"], refunded: ["Dikembalikan", "b-neu"] } as const;

export default async function Transaksi() {
  const u = await requireUser("/akun/transaksi");
  const o = schema.orders, p = schema.plans;
  const rows = await db.select({ o, plan: p.name }).from(o).innerJoin(p, eq(p.id, o.planId)).where(eq(o.userId, u.id)).orderBy(desc(o.createdAt)).limit(100);
  if (!rows.length) return (
    <div className="ph" style={{ marginTop: 10 }}><h2 style={{ fontSize: 20, fontWeight: 800 }}>Belum ada transaksi</h2>
      <p>Pembelian paket premium akan tercatat di sini.</p>
      <div style={{ marginTop: 16 }}><Link className="btn pre lg" href="/harga">Lihat paket premium</Link></div></div>
  );
  const waiting = rows.some(({ o: r }) => r.status === "pending" && r.expiresAt && r.expiresAt > new Date());
  return (
    <div className="card" style={{ padding: 0 }}>
      {waiting && <PendingRefresh />}
      {rows.map(({ o: r, plan }) => (
        <div className="txr" key={r.id}>
          <div><b>{plan}</b><p className="mu" style={{ fontSize: 13 }}>{r.invoiceNo} · {r.createdAt.toLocaleDateString("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" })}{r.method ? ` · ${r.method}` : ""}</p></div>
          <div className="r"><b>Rp {r.amount.toLocaleString("id-ID")}</b><span className={`badge ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span>
          {r.status === "pending" && r.paymentUrl && r.expiresAt && r.expiresAt > new Date() && <PayLink url={r.paymentUrl} />}</div>
        </div>
      ))}
    </div>
  );
}
