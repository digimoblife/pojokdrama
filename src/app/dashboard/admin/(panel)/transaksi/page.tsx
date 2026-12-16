import Link from "next/link";
import { and, desc, eq, gte, ilike, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { ADMIN_PATH, requireAdmin } from "@/lib/admin-auth";
import { Select } from "@/components/Select";
import { ORDER_LABEL, ORDER_SEV } from "@/lib/order-labels";
import { first, type SP } from "@/components/admin/Flash";

const rp = (n: number) => `Rp ${n.toLocaleString("id-ID")}`;
const when = (d: Date | null) => d ? d.toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }) : "—";
const PER = 50;

export default async function Transactions({ searchParams }: { searchParams: SP }) {
  await requireAdmin();
  const sp = await searchParams;
  const o = schema.orders, u = schema.users, p = schema.plans;
  const st = first(sp.status), q = first(sp.q).trim().slice(0, 80), range = first(sp.rentang) || "30";
  const page = Math.max(1, parseInt(first(sp.hal) || "1", 10) || 1);
  const days = range === "all" ? null : Math.min(365, Math.max(1, parseInt(range, 10) || 30));
  const conds: SQL[] = [];
  if (st in ORDER_LABEL) conds.push(eq(o.status, st as keyof typeof ORDER_LABEL));
  if (days) conds.push(gte(o.createdAt, sql`now() - ${days} * interval '1 day'`));
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
    conds.push(or(ilike(o.invoiceNo, like), ilike(u.email, like), ilike(u.name, like), ilike(o.gatewayRef, like))!);
  }
  const where = conds.length ? and(...conds) : undefined;
  const [sum] = await db.select({
    n: sql<number>`count(*)::int`,
    paid: sql<number>`count(*) filter (where ${o.status} = 'paid')::int`,
    pending: sql<number>`count(*) filter (where ${o.status} = 'pending' and (${o.expiresAt} is null or ${o.expiresAt} > now()))::int`,
    revenue: sql<number>`coalesce(sum(${o.amount}) filter (where ${o.status} = 'paid'), 0)::int`,
  }).from(o).innerJoin(u, eq(u.id, o.userId)).where(where);
  const rows = await db.select({ o, plan: p.name, name: u.name, email: u.email }).from(o)
    .innerJoin(u, eq(u.id, o.userId)).innerJoin(p, eq(p.id, o.planId)).where(where)
    .orderBy(desc(o.createdAt)).limit(PER).offset((page - 1) * PER);
  const pages = Math.max(1, Math.ceil(sum.n / PER));
  const qs = (n: number) => { const s = new URLSearchParams(); if (st) s.set("status", st); if (q) s.set("q", q); s.set("rentang", range); s.set("hal", String(n)); return `?${s}`; };
  const kpi: [string, string][] = [["Pendapatan (berhasil)", rp(sum.revenue)], ["Transaksi", String(sum.n)], ["Berhasil", String(sum.paid)], ["Menunggu bayar", String(sum.pending)]];

  return (
    <>
      <div className="pgh"><div><h1>Transaksi</h1><p>Semua pembelian paket premium. Angka di atas mengikuti filter yang aktif.</p></div></div>
      <div className="kp">
        {kpi.map(([l, v]) => <div className="card" key={l}><div className="l">{l}</div><div className="v">{v}</div></div>)}
      </div>
      <form method="get" className="tools" style={{ margin: "16px 0 14px" }}>
        <input className="fi" name="q" defaultValue={q} placeholder="Cari invoice, email, nama, atau ref gateway…" aria-label="Cari transaksi" />
        <Select name="status" ariaLabel="Status" defaultValue={st}
          options={[{ value: "", label: "Semua status" }, ...Object.entries(ORDER_LABEL).map(([value, label]) => ({ value, label }))]} />
        <Select name="rentang" ariaLabel="Rentang" defaultValue={range}
          options={[{ value: "7", label: "7 hari" }, { value: "30", label: "30 hari" }, { value: "90", label: "90 hari" }, { value: "365", label: "1 tahun" }, { value: "all", label: "Semua waktu" }]} />
        <button className="btn gh" type="submit">Terapkan</button>
      </form>
      <div className="tw"><table>
        <thead><tr><th>Invoice</th><th>Pengguna</th><th>Paket</th><th>Jumlah</th><th>Metode</th><th>Status</th><th>Dibuat</th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={7} className="mu2">Tidak ada transaksi.</td></tr>}
          {rows.map(({ o: r, plan, name, email }) => (
            <tr key={r.id}>
              <td><Link href={`${ADMIN_PATH}/transaksi/${r.id}`}><b>{r.invoiceNo}</b></Link></td>
              <td>{name}<div className="mu2">{email}</div></td>
              <td>{plan}</td>
              <td className="num">{rp(r.amount)}</td>
              <td>{r.method ?? "—"}</td>
              <td><span className={`sev ${ORDER_SEV[r.status]}`}>{ORDER_LABEL[r.status]}</span></td>
              <td>{when(r.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
      {pages > 1 && (
        <div className="tools" style={{ marginTop: 14, justifyContent: "center" }}>
          {page > 1 && <Link className="btn gh" href={qs(page - 1)}>Sebelumnya</Link>}
          <span className="mu">Halaman {page} dari {pages}</span>
          {page < pages && <Link className="btn gh" href={qs(page + 1)}>Berikutnya</Link>}
        </div>
      )}
    </>
  );
}
