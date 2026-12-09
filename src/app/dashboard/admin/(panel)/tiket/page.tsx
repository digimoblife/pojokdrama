import Link from "next/link";
import { and, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { ADMIN_PATH, requireAdmin } from "@/lib/admin-auth";
import { Flash, first, type SP } from "@/components/admin/Flash";
import { Select } from "@/components/Select";
import { KINDS, STATUS, isKind, isStatus, sweepTickets, ticketNo } from "@/lib/tickets";

const sevOf = { new: "hi", in_progress: "md", waiting_user: "lo", resolved: "lo", closed: "lo" } as const;
const when = (d: Date) => d.toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });

export default async function Tickets({ searchParams }: { searchParams: SP }) {
  await requireAdmin();
  await sweepTickets();
  const sp = await searchParams;
  const st = first(sp.status) || "open", kd = first(sp.jenis), q = first(sp.q).trim().slice(0, 80);
  const t = schema.tickets, u = schema.users;
  const conds: SQL[] = [];
  if (st === "open") conds.push(inArray(t.status, ["new", "in_progress", "waiting_user"]));
  else if (isStatus(st)) conds.push(eq(t.status, st));
  if (isKind(kd)) conds.push(eq(t.kind, kd));
  if (q) {
    const num = parseInt(q.replace(/^t-?/i, ""), 10);
    conds.push(or(ilike(t.titleLabel, `%${q.replace(/[%_\\]/g, "\\$&")}%`), Number.isInteger(num) ? eq(t.id, num) : undefined)!);
  }
  const same = sql<number>`(select count(*)::int from tickets x where x.title_id = ${t.titleId} and x.episode_number is not distinct from ${t.episodeNumber} and x.status in ('new','in_progress','waiting_user') and ${t.titleId} is not null)`;
  const rows = await db.select({ t, name: u.name, same }).from(t).innerJoin(u, eq(u.id, t.userId))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(sql`${t.adminUnread} desc`, desc(t.lastMessageAt)).limit(200);

  return (
    <>
      <div className="pgh"><div><h1>Tiket</h1><p>Laporan masalah video dari pengguna. Yang belum dibaca ada di paling atas.</p></div></div>
      <Flash ok={first(sp.ok)} err={first(sp.err)} />
      <form method="get" className="tools" style={{ marginBottom: 14 }}>
        <input className="fi" name="q" defaultValue={q} placeholder="Cari judul atau nomor (T-12)…" aria-label="Cari tiket" />
        <Select name="status" ariaLabel="Status" defaultValue={st}
          options={[{ value: "open", label: "Terbuka" }, { value: "all", label: "Semua status" }, ...Object.entries(STATUS).map(([k, v]) => ({ value: k, label: v }))]} />
        <Select name="jenis" ariaLabel="Jenis" defaultValue={kd}
          options={[{ value: "", label: "Semua jenis" }, ...Object.entries(KINDS).map(([k, v]) => ({ value: k, label: v }))]} />
        <button className="btn gh" type="submit">Terapkan</button>
      </form>
      <div className="tw"><table>
        <thead><tr><th>No</th><th>Judul</th><th>Jenis</th><th>Pengguna</th><th>Status</th><th>Terakhir</th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={6} className="mu2">Tidak ada tiket.</td></tr>}
          {rows.map(({ t: r, name, same: n }) => (
            <tr key={r.id}>
              <td><Link href={`${ADMIN_PATH}/tiket/${r.id}`}><b>{ticketNo(r.id)}</b></Link>{r.adminUnread && <span className="sev hi" style={{ marginLeft: 6 }}>baru</span>}</td>
              <td>{r.titleLabel ?? "Umum"}{r.episodeNumber ? ` · Eps ${r.episodeNumber}` : ""}{n > 1 && <span className="sev md" style={{ marginLeft: 6 }}>{n} laporan sama</span>}</td>
              <td>{KINDS[r.kind]}</td>
              <td>{name}</td>
              <td><span className={`sev ${sevOf[r.status]}`}>{STATUS[r.status]}</span></td>
              <td>{when(r.lastMessageAt)}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </>
  );
}
