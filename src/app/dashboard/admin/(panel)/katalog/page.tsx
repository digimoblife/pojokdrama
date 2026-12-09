import Link from "next/link";
import { and, count, desc, eq, ilike, sql, type SQL } from "drizzle-orm";
import { db, schema, } from "@/db";
import { CATEGORIES } from "@/db/schema";
import { ADMIN_PATH, requireAdmin } from "@/lib/admin-auth";
import { Flash, first, type SP } from "@/components/admin/Flash";
import { retryPosters } from "../../actions";
import { posterSrc } from "@/lib/titles";
import { Select } from "@/components/Select";

const PER = 25;
const STATUS = { published: "Terbit", draft: "Draft", hidden: "Disembunyikan" } as const;

export default async function Catalog({ searchParams }: { searchParams: SP }) {
  await requireAdmin();
  const sp = await searchParams;
  const q = first(sp.q).trim().slice(0, 100), cat = first(sp.kategori), st = first(sp.status);
  const page = Math.max(1, parseInt(first(sp.hal), 10) || 1);
  const t = schema.titles;
  const conds: SQL[] = [];
  if (q) conds.push(ilike(t.title, `%${q.replace(/[%_\\]/g, "\\$&")}%`));
  if ((CATEGORIES as readonly string[]).includes(cat)) conds.push(eq(t.category, cat as (typeof CATEGORIES)[number]));
  if (st in STATUS) conds.push(eq(t.status, st as keyof typeof STATUS));
  const where = conds.length ? and(...conds) : undefined;

  const [{ n }] = await db.select({ n: count() }).from(t).where(where);
  const rows = await db.select().from(t).where(where).orderBy(desc(t.id)).limit(PER).offset((page - 1) * PER);
  const pages = Math.max(1, Math.ceil(n / PER));
  const [pc] = await db.select({
    queued: count(sql`case when ${t.posterSourceUrl} is not null and ${t.posterCheckedAt} is null then 1 end`),
    failed: count(sql`case when ${t.posterError} is not null then 1 end`),
    none: count(sql`case when ${t.posterSourceUrl} is null and ${t.posterPath} is null then 1 end`),
  }).from(t);
  const href = (p: number) => {
    const u = new URLSearchParams();
    if (q) u.set("q", q); if (cat) u.set("kategori", cat); if (st) u.set("status", st); if (p > 1) u.set("hal", String(p));
    return `${ADMIN_PATH}/katalog${u.size ? `?${u}` : ""}`;
  };

  return (
    <>
      <div className="pgh"><div><h1>Katalog</h1><p>{n} judul</p></div>
        <div className="tools">
          {pc.failed > 0 && <form action={retryPosters}><button className="btn gh" type="submit">Ulang {pc.failed} poster gagal</button></form>}
          <Link className="btn pri" href={`${ADMIN_PATH}/katalog/impor`}>Impor katalog</Link>
        </div></div>
      <Flash ok={first(sp.ok)} err={first(sp.err)} />
      {(pc.queued > 0 || pc.failed > 0 || pc.none > 0) && (
        <div className="note" style={{ marginBottom: 14 }}>
          Poster: {pc.queued > 0 && <>{pc.queued} sedang diunduh di latar belakang (muat ulang halaman untuk melihat kemajuan). </>}
          {pc.failed > 0 && <>{pc.failed} gagal diunduh (alasan ada di halaman judul). </>}
          {pc.none > 0 && <>{pc.none} judul belum punya URL poster.</>}
        </div>
      )}
      <form method="get" className="tools" style={{ marginBottom: 14 }}>
        <input className="fi" name="q" defaultValue={q} placeholder="Cari judul…" aria-label="Cari judul" />
        <Select name="kategori" ariaLabel="Kategori" defaultValue={cat}
          options={[{ value: "", label: "Semua kategori" }, ...CATEGORIES.map((c) => ({ value: c, label: c }))]} />
        <Select name="status" ariaLabel="Status" defaultValue={st}
          options={[{ value: "", label: "Semua status" }, ...Object.entries(STATUS).map(([k, v]) => ({ value: k, label: v }))]} />
        <button className="btn gh" type="submit">Terapkan</button>
      </form>
      <div className="tw"><table>
        <thead><tr><th style={{ width: 52 }}><span className="sr">Poster</span></th><th>Judul</th><th>Tahun</th><th>Kategori</th><th>Jenis</th><th>Status</th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={6} className="mu2">Tidak ada judul.</td></tr>}
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.posterPath
                // eslint-disable-next-line @next/next/no-img-element -- thumbnail poster lokal
                ? <img className="pth" src={posterSrc(r.posterPath)!} alt="" width={36} height={54} loading="lazy" />
                : <span className="pth none" title={r.posterError ? `Gagal: ${r.posterError}` : r.posterSourceUrl ? "Sedang diunduh" : "Tanpa poster"}>{r.posterError ? "!" : r.posterSourceUrl ? "…" : ""}</span>}</td>
              <td><Link href={`${ADMIN_PATH}/katalog/${r.id}`}><b>{r.title}</b></Link></td>
              <td>{r.year}</td><td>{r.category}</td><td>{r.type === "film" ? "Film" : "Serial"}</td><td>{STATUS[r.status]}</td>
            </tr>
          ))}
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
