import Link from "next/link";
import { and, eq, isNotNull, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ADMIN_PATH, requireAdmin } from "@/lib/admin-auth";

export default async function Problems() {
  await requireAdmin();
  const m = schema.mediaSources, t = schema.titles, e = schema.episodes;
  const rows = await db.select({ id: t.id, title: t.title, ep: e.number, q: m.quality, msg: m.checkStatus, at: m.checkedAt })
    .from(m).leftJoin(e, eq(e.id, m.episodeId)).innerJoin(t, sql`${t.id} = coalesce(${m.titleId}, ${e.titleId})`)
    .where(and(isNotNull(m.checkStatus), ne(m.checkStatus, "ok"))).limit(300);
  return (
    <>
      <div className="pgh"><div><h1>Video bermasalah</h1><p>URL yang gagal pada pengecekan terakhir. Cek dilakukan dari halaman edit judul.</p></div></div>
      <div className="tw"><table>
        <thead><tr><th>Judul</th><th>Bagian</th><th>Kualitas</th><th>Masalah</th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={4} className="mu2">Tidak ada masalah yang tercatat.</td></tr>}
          {rows.map((r, i) => (
            <tr key={i}>
              <td><Link href={`${ADMIN_PATH}/katalog/${r.id}`}>{r.title}</Link></td>
              <td>{r.ep ? `Episode ${r.ep}` : "Film"}</td><td>{r.q}p</td><td><span className="sev hi">{r.msg}</span></td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </>
  );
}
