import Link from "next/link";
import { and, asc, count, desc, eq, ilike, or, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { ADMIN_PATH, requireAdmin } from "@/lib/admin-auth";
import {
  activeEndSql, anyMemberSql, isLifetimeSql, lastActiveSql, ordersSql, statusOf, statusWhere, USER_STATUS,
} from "@/lib/admin-users";
import { Flash, first, type SP } from "@/components/admin/Flash";
import { Select } from "@/components/Select";

const PER = 25;
const SORTS = { baru: "Terbaru bergabung", lama: "Terlama bergabung", nama: "Nama A-Z", aktif: "Terakhir menonton" } as const;
const d = (x: Date | string | null) => x ? new Date(x).toLocaleDateString("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" }) : "—";

export default async function Users({ searchParams }: { searchParams: SP }) {
  await requireAdmin();
  const sp = await searchParams;
  const q = first(sp.q).trim().slice(0, 100), st = first(sp.status), sort = (first(sp.urut) in SORTS ? first(sp.urut) : "baru") as keyof typeof SORTS;
  const page = Math.max(1, parseInt(first(sp.hal), 10) || 1);
  const u = schema.users;
  const conds: SQL[] = [eq(u.role, "user")];
  if (q) { const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`; conds.push(or(ilike(u.name, like), ilike(u.email, like))!); }
  const sw = statusWhere(st); if (sw) conds.push(sw);
  const where = and(...conds);
  const order = sort === "lama" ? [asc(u.createdAt)] : sort === "nama" ? [asc(u.name)] : sort === "aktif" ? [desc(lastActiveSql)] : [desc(u.createdAt)];

  const [{ n }] = await db.select({ n: count() }).from(u).where(where);
  const rows = await db.select({
    id: u.id, name: u.name, email: u.email, google: u.googleId, banned: u.isBanned, joined: u.createdAt,
    lifetime: isLifetimeSql, activeEnd: activeEndSql, anyMember: anyMemberSql, orders: ordersSql, last: lastActiveSql,
  }).from(u).where(where).orderBy(...order).limit(PER).offset((page - 1) * PER);
  const pages = Math.max(1, Math.ceil(n / PER));
  const href = (p: number) => {
    const x = new URLSearchParams();
    if (q) x.set("q", q); if (st) x.set("status", st); if (sort !== "baru") x.set("urut", sort); if (p > 1) x.set("hal", String(p));
    return `${ADMIN_PATH}/pengguna${x.size ? `?${x}` : ""}`;
  };

  return (
    <>
      <div className="pgh"><div><h1>Pengguna</h1><p>{n} akun{q || st ? " cocok dengan filter" : ""}. Buka pengguna untuk memberi premium, memblokir, atau mengirim reset password.</p></div>
        <div className="tools"><Link className="btn pre" href={`${ADMIN_PATH}/pengguna/gratis`}>Beri langganan gratis</Link></div></div>
      <Flash ok={first(sp.ok)} err={first(sp.err)} />
      <form method="get" className="tools" style={{ marginBottom: 14 }}>
        <input className="fi" type="search" name="q" defaultValue={q} placeholder="Cari nama atau email" aria-label="Cari pengguna" />
        <Select name="status" ariaLabel="Status" defaultValue={st}
          options={[{ value: "", label: "Semua status" }, ...Object.entries(USER_STATUS).map(([k, [l]]) => ({ value: k, label: l }))]} />
        <Select name="urut" ariaLabel="Urutkan" defaultValue={sort}
          options={Object.entries(SORTS).map(([k, l]) => ({ value: k, label: l }))} />
        <button className="btn gh" type="submit">Terapkan</button>
      </form>
      <div className="tw"><table>
        <thead><tr><th>Pengguna</th><th>Status</th><th className="num">Order lunas</th><th>Bergabung</th><th>Terakhir menonton</th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={5} className="mu2" style={{ padding: 30, textAlign: "center" }}>Tidak ada pengguna yang cocok.</td></tr>}
          {rows.map((r) => {
            const s = statusOf(r);
            return (
              <tr key={r.id}>
                <td><Link href={`${ADMIN_PATH}/pengguna/${r.id}`}><b>{r.name}</b></Link><div className="mu2">{r.email}{r.google ? " · Google" : ""}</div></td>
                <td><span className={`badge ${USER_STATUS[s][1]}`}>{USER_STATUS[s][0]}</span>{s === "premium" && <div className="mu2">sampai {d(r.activeEnd)}</div>}</td>
                <td className="num">{r.orders}</td>
                <td className="mu2">{d(r.joined)}</td>
                <td className="mu2">{d(r.last)}</td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
      <div className="pg"><span>Halaman {page} dari {pages}</span>
        <div className="btns">
          {page > 1 && <Link className="btn gh" href={href(page - 1)}>Sebelumnya</Link>}
          {page < pages && <Link className="btn gh" href={href(page + 1)}>Berikutnya</Link>}
        </div></div>
    </>
  );
}
