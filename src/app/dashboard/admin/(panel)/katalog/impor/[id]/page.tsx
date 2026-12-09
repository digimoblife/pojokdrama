import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ADMIN_PATH, requireAdmin } from "@/lib/admin-auth";
import type { Rejected, TitlePlan } from "@/lib/import";
import { commitImportJob } from "../../../../actions";
import { Flash, first, type SP } from "@/components/admin/Flash";
import { Select } from "@/components/Select";

const SHOW = 200;

export default async function ImportJob({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  await requireAdmin();
  const id = parseInt((await params).id, 10);
  const sp = await searchParams;
  if (!Number.isInteger(id)) notFound();
  const [job] = await db.select().from(schema.importJobs).where(eq(schema.importJobs.id, id)).limit(1);
  if (!job) notFound();
  const rep = (job.report ?? {}) as { titles?: TitlePlan[]; rejected?: Rejected[]; stats?: { created: number; updated: number; episodes: number; sources: number }; publishStatus?: string };
  const titles = rep.titles ?? [], rejected = rep.rejected ?? [];

  const existing = new Set((await db.select({ t: schema.titles.title, y: schema.titles.year, c: schema.titles.category }).from(schema.titles))
    .map((x) => `${x.t}|${x.y}|${x.c}`));
  const isNew = (t: TitlePlan) => !existing.has(`${t.title}|${t.year}|${t.category}`);
  const newCount = titles.filter(isNew).length;
  const eps = titles.reduce((n, t) => n + t.episodes.length, 0);
  const warnCount = titles.filter((t) => t.warnings.length).length;
  const done = job.status === "done";

  return (
    <>
      <div className="pgh"><div><h1>{done ? "Hasil impor" : "Pratinjau impor"}</h1><p>{job.fileName}</p></div>
        <div className="tools"><Link className="btn gh" href={`${ADMIN_PATH}/katalog/impor`}>Kembali</Link></div></div>
      <Flash ok={first(sp.ok)} err={first(sp.err)} />

      {done && rep.stats && (
        <div className="note"><b>Impor selesai.</b> {rep.stats.created} judul baru, {rep.stats.updated} diperbarui, {rep.stats.episodes} episode, {rep.stats.sources} sumber video. Judul baru berstatus {rep.publishStatus === "draft" ? "Draft" : "Terbit"}.</div>
      )}
      {job.status === "failed" && <div className="note" style={{ color: "var(--dt)" }}>Impor ini gagal dan tidak ada data yang tersimpan. Buat impor baru.</div>}

      <div className="kp k3">
        <div className="card"><div className="l">Baris terbaca</div><div className="v">{job.rowsRead}</div></div>
        <div className="card"><div className="l">Judul valid</div><div className="v">{titles.length}</div>{!done && <div className="d">{newCount} baru, {titles.length - newCount} sudah ada</div>}</div>
        <div className="card"><div className="l">Episode / video</div><div className="v">{eps}</div></div>
        <div className="card"><div className="l">Baris ditolak</div><div className={`v ${rejected.length ? "dn" : ""}`}>{rejected.length}</div></div>
        <div className="card"><div className="l">Judul dengan peringatan</div><div className="v">{warnCount}</div></div>
      </div>

      {job.status === "preview" && (
        titles.length === 0 ? <div className="note">Tidak ada judul valid untuk diimpor. Perbaiki berkas lalu unggah ulang.</div> : (
          <form action={commitImportJob} className="card" style={{ marginBottom: 18, display: "grid", gap: 12 }}>
            <input type="hidden" name="jobId" value={job.id} />
            <h2 style={{ marginBottom: 0 }}>Konfirmasi impor</h2>
            <label className="fr">Status judul baru
              <Select name="status" ariaLabel="Status judul baru" defaultValue="published" className="w260"
                options={[{ value: "published", label: "Terbit (langsung tampil di situs)" }, { value: "draft", label: "Draft (disembunyikan dulu)" }]} />
              <small>Judul yang sudah ada tetap pada statusnya; metadata dan URL video diperbarui dari berkas.</small>
            </label>
            <div><button className="btn pri" type="submit">Impor {titles.length} judul</button></div>
          </form>
        )
      )}

      {rejected.length > 0 && (
        <>
          <h2 className="vt">Baris ditolak ({rejected.length})</h2>
          <div className="tw"><table>
            <thead><tr><th>Baris</th><th>Judul</th><th>Alasan</th></tr></thead>
            <tbody>{rejected.slice(0, SHOW).map((r, i) => <tr key={i}><td>{r.line}</td><td>{r.title}</td><td>{r.message}</td></tr>)}</tbody>
          </table></div>
          {rejected.length > SHOW && <p className="mu2" style={{ marginTop: 6 }}>Menampilkan {SHOW} pertama.</p>}
        </>
      )}

      <h2 className="vt">Judul ({titles.length})</h2>
      <div className="tw"><table>
        <thead><tr><th>Judul</th><th>Tahun</th><th>Kategori</th><th>Jenis</th><th className="num">Episode</th><th>Rilis</th><th>Keterangan</th></tr></thead>
        <tbody>
          {titles.slice(0, SHOW).map((t, i) => (
            <tr key={i}>
              <td>{t.title}</td><td>{t.year}</td><td>{t.category}</td><td>{t.type === "film" ? "Film" : "Serial"}</td>
              <td className="num">{t.type === "film" ? "—" : t.episodes.length}</td>
              <td>{t.releaseDate ?? "—"}</td>
              <td className="mu2">{done ? null : <>{isNew(t) ? "Baru" : "Diperbarui"}{t.warnings.length > 0 && " · "}</>}{t.warnings.join(" · ")}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
      {titles.length > SHOW && <p className="mu2" style={{ marginTop: 6 }}>Menampilkan {SHOW} pertama dari {titles.length}.</p>}
    </>
  );
}
