import Link from "next/link";
import { desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/admin-auth";
import { first, type SP } from "@/components/admin/Flash";

const PER = 50;
const when = (d: Date) => d.toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });

export default async function ActivityLog({ searchParams }: { searchParams: SP }) {
  await requireAdmin();
  const sp = await searchParams;
  const q = first(sp.q).trim().slice(0, 80);
  const page = Math.max(1, parseInt(first(sp.hal) || "1", 10) || 1);
  const a = schema.auditLogs, u = schema.users;
  const like = q ? `%${q.replace(/[%_\\]/g, "\\$&")}%` : null;
  const where: SQL | undefined = like ? or(ilike(a.action, like), ilike(u.name, like), ilike(a.entity, like)) : undefined;
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(a).leftJoin(u, eq(u.id, a.adminId)).where(where);
  const rows = await db.select({ a, who: u.name }).from(a).leftJoin(u, eq(u.id, a.adminId)).where(where)
    .orderBy(desc(a.at)).limit(PER).offset((page - 1) * PER);
  const pages = Math.max(1, Math.ceil(n / PER));
  const href = (p: number) => `?${new URLSearchParams({ ...(q ? { q } : {}), hal: String(p) })}`;
  return (
    <>
      <div className="pgh"><div><h1>Log aktivitas</h1><p>Catatan tindakan admin: perubahan katalog, pengguna, pengaturan, dan integrasi. {n.toLocaleString("id-ID")} catatan.</p></div></div>
      <form method="get" className="tools" style={{ marginBottom: 14 }}>
        <input className="fi" name="q" defaultValue={q} placeholder="Cari tindakan, admin, atau objek…" aria-label="Cari log" />
        <button className="btn gh" type="submit">Cari</button>
      </form>
      <div className="tw"><table>
        <thead><tr><th>Waktu</th><th>Admin</th><th>Tindakan</th><th>Objek</th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={4} className="mu2">Belum ada aktivitas.</td></tr>}
          {rows.map(({ a: r, who }) => (
            <tr key={r.id}><td style={{ whiteSpace: "nowrap" }}>{when(r.at)}</td><td>{who ?? "—"}</td><td>{r.action}</td><td>{r.entity ? `${r.entity}${r.entityId ? ` #${r.entityId}` : ""}` : "—"}</td></tr>
          ))}
        </tbody>
      </table></div>
      {pages > 1 && (
        <div className="tools" style={{ marginTop: 14, justifyContent: "center" }}>
          {page > 1 && <Link className="btn gh" href={href(page - 1)}>Sebelumnya</Link>}
          <span className="mu">Halaman {page} dari {pages}</span>
          {page < pages && <Link className="btn gh" href={href(page + 1)}>Berikutnya</Link>}
        </div>
      )}
    </>
  );
}
