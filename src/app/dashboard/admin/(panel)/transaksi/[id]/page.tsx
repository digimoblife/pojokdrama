import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq, ilike, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { ADMIN_PATH, requireAdmin } from "@/lib/admin-auth";
import { ORDER_LABEL, ORDER_SEV } from "@/lib/order-labels";

const rp = (n: number) => `Rp ${n.toLocaleString("id-ID")}`;
const when = (d: Date | null) => d ? d.toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Asia/Jakarta" }) : "—";

export default async function TransactionDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const id = parseInt((await params).id, 10);
  if (!Number.isInteger(id)) notFound();
  const o = schema.orders;
  const [row] = await db.select({ o, plan: schema.plans.name, name: schema.users.name, email: schema.users.email, uid: schema.users.id }).from(o)
    .innerJoin(schema.users, eq(schema.users.id, o.userId)).innerJoin(schema.plans, eq(schema.plans.id, o.planId)).where(eq(o.id, id)).limit(1);
  if (!row) notFound();
  const r = row.o;
  const [member] = await db.select().from(schema.memberships).where(eq(schema.memberships.orderId, id)).limit(1);
  const keys = [r.invoiceNo, ...(r.gatewayRef ? [r.gatewayRef] : [])].map((k) => `%${k.replace(/[%_\\]/g, "\\$&")}%`);
  const logs = await db.select().from(schema.webhookLogs).where(or(...keys.map((k) => ilike(schema.webhookLogs.payload, k)))!).orderBy(desc(schema.webhookLogs.receivedAt)).limit(20);
  const line = (l: string, v: React.ReactNode) => <tr><td className="mu" style={{ width: 200 }}>{l}</td><td>{v}</td></tr>;

  return (
    <>
      <div className="pgh"><div><h1>{r.invoiceNo}</h1><p>{row.plan} · {rp(r.amount)} · <span className={`sev ${ORDER_SEV[r.status]}`}>{ORDER_LABEL[r.status]}</span></p></div>
        <div className="tools"><Link className="btn gh" href={`${ADMIN_PATH}/transaksi`}>Kembali</Link>
          <Link className="btn gh" href={`${ADMIN_PATH}/pengguna/${row.uid}`}>Lihat pengguna</Link></div></div>
      <div className="card" style={{ marginBottom: 16 }}>
        <h2>Rincian</h2>
        <div className="tw"><table><tbody>
          {line("Pengguna", <>{row.name} ({row.email})</>)}
          {line("Paket", row.plan)}
          {line("Jumlah", rp(r.amount))}
          {line("Jenis harga", r.priceKind === "new_user" ? `Harga pengguna baru${r.listPrice ? ` (normal ${rp(r.listPrice)})` : ""}` : "Harga normal")}
          {line("Metode", r.method ?? "—")}
          {line("Ref gateway", r.gatewayRef ?? "—")}
          {line("Dibuat", when(r.createdAt))}
          {line("Kedaluwarsa", when(r.expiresAt))}
          {line("Dibayar", when(r.paidAt))}
          {line("Keanggotaan", member ? (member.isLifetime ? "Seumur hidup" : `${when(member.startsAt)} sampai ${when(member.endsAt)}`) : "Belum ada (belum dibayar)")}
        </tbody></table></div>
      </div>
      <div className="card">
        <h2>Log webhook terkait</h2>
        {logs.length === 0 ? <p className="mu2">Tidak ada webhook yang cocok dengan invoice ini.</p> : (
          <div className="tw"><table>
            <thead><tr><th>Diterima</th><th>Gateway</th><th>Tipe</th><th>Tanda tangan</th><th>Hasil</th></tr></thead>
            <tbody>{logs.map((w) => <tr key={w.id}><td>{when(w.receivedAt)}</td><td>{w.gateway}</td><td>{w.type ?? "—"}</td><td>{w.signatureOk ? "Valid" : "Tidak valid"}</td><td>{w.result ?? "—"}</td></tr>)}</tbody>
          </table></div>
        )}
      </div>
    </>
  );
}
