import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ADMIN_PATH, requireAdmin } from "@/lib/admin-auth";
import { sourceRows } from "@/lib/admin-data";
import { checkSources, deleteEpisode, deleteTitle, savePoster, saveSources, saveTitle } from "../../../actions";
import { ConfirmButton } from "@/components/admin/ConfirmButton";
import { posterSrc } from "@/lib/titles";
import { Flash, first, type SP } from "@/components/admin/Flash";
import { Select } from "@/components/Select";
import { CATEGORIES } from "@/db/schema";

export default async function EditTitle({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  await requireAdmin();
  const id = parseInt((await params).id, 10);
  const sp = await searchParams;
  if (!Number.isInteger(id)) notFound();
  const [t] = await db.select().from(schema.titles).where(eq(schema.titles.id, id)).limit(1);
  if (!t) notFound();
  const src = await sourceRows(id, t.type);
  const eps = t.type === "series" ? await db.select({ number: schema.episodes.number }).from(schema.episodes).where(eq(schema.episodes.titleId, id)).orderBy(schema.episodes.number) : [];
  const when = (d: Date | null) => d ? d.toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Jakarta" }) : "";

  return (
    <>
      <div className="pgh"><div><h1>{t.title}</h1><p>{t.category} · {t.type === "film" ? "Film" : "Serial"} · {t.tags.length ? t.tags.join(", ") : "tanpa tag"}</p></div>
        <div className="tools">
          <Link className="btn gh" href={`${ADMIN_PATH}/katalog`}>Kembali</Link>
          {t.status === "published" && <a className="btn gh" href={`/${t.type}/${t.slug}`} target="_blank" rel="noopener">Lihat di situs</a>}
        </div></div>
      <Flash ok={first(sp.ok)} err={first(sp.err)} />

      <form action={saveTitle} className="card" style={{ marginBottom: 18 }}>
        <input type="hidden" name="id" value={t.id} />
        <h2>Informasi judul</h2>
        <div className="fgrid">
          <label className="fr">Judul<input className="fi" name="title" defaultValue={t.title} required maxLength={200} /></label>
          <label className="fr">Kategori
            <Select name="category" ariaLabel="Kategori" defaultValue={t.category}
              options={CATEGORIES.filter((c) => t.type === "film" || !c.startsWith("Film ")).map((c) => ({ value: c, label: c }))} />
          </label>
          <label className="fr">Tahun<input className="fi" name="year" type="number" defaultValue={t.year} required /></label>
          <label className="fr">Tanggal rilis <small>untuk urutan Baru Tayang</small>
            <input className="fi" name="releaseDate" type="date" defaultValue={t.releaseDate ?? ""} /></label>
          <label className="fr">Status
            <Select name="status" ariaLabel="Status" defaultValue={t.status}
              options={[{ value: "published", label: "Terbit" }, { value: "draft", label: "Draft" }, { value: "hidden", label: "Disembunyikan" }]} />
          </label>
          <label className="fr">Sutradara<input className="fi" name="director" defaultValue={t.director ?? ""} maxLength={200} /></label>
          {t.type === "series" ? (
            <>
              <label className="fr">Status serial
                <Select name="seriesState" ariaLabel="Status serial" defaultValue={t.seriesState ?? "complete"}
                  options={[{ value: "complete", label: "Tamat" }, { value: "ongoing", label: "Sedang tayang" }]} />
              </label>
              <label className="fr">Total episode<input className="fi" name="totalEpisodes" type="number" min={1} defaultValue={t.totalEpisodes ?? ""} /></label>
            </>
          ) : (
            <label className="fr">Durasi (menit)<input className="fi" name="runtime" type="number" min={1} defaultValue={t.runtimeMinutes ?? ""} /></label>
          )}
        </div>
        <label className="fr" style={{ marginTop: 14 }}>Pemeran <small>dipisah koma atau titik koma</small>
          <input className="fi" name="cast" defaultValue={t.cast.join(", ")} /></label>
        <label className="fr" style={{ marginTop: 14 }}>Sinopsis
          <textarea name="overview" defaultValue={t.overview ?? ""} rows={5} /></label>
        <div style={{ marginTop: 14 }}><button className="btn pri" type="submit">Simpan perubahan</button></div>
      </form>

      <form action={savePoster} className="card pcard" style={{ marginBottom: 18 }}>
        <input type="hidden" name="id" value={t.id} />
        {t.posterPath
          // eslint-disable-next-line @next/next/no-img-element -- poster lokal
          ? <img src={posterSrc(t.posterPath)!} alt={`Poster ${t.title}`} width={120} height={180} />
          : <div className="pempty">Belum ada poster</div>}
        <div style={{ display: "grid", gap: 10, alignContent: "start", minWidth: 0 }}>
          <h2 style={{ margin: 0 }}>Poster</h2>
          <p className="mu2" style={{ margin: 0 }}>
            {t.posterError ? <span style={{ color: "var(--dt)" }}>Gagal diunduh: {t.posterError}{t.posterCheckedAt ? ` (${when(t.posterCheckedAt)})` : ""}</span>
              : t.posterPath ? `Disimpan di server kita sebagai WebP${t.posterCheckedAt ? `, ${when(t.posterCheckedAt)}` : ""}.`
              : t.posterSourceUrl ? "Dalam antrean unduh." : "URL poster kosong."}
          </p>
          <label className="fr">URL sumber poster <small>gambar diunduh sekali lalu disimpan ulang; situs tidak memuat dari URL ini</small>
            <input className="fi" name="posterUrl" type="url" defaultValue={t.posterSourceUrl ?? ""} placeholder="https://…" required maxLength={2000} /></label>
          <div><button className="btn gh" type="submit">Simpan dan unduh poster</button></div>
        </div>
      </form>

      <div className="card">
        <div className="pgh" style={{ marginBottom: 10 }}>
          <h2 style={{ margin: 0 }}>URL video ({src.length})</h2>
          <form action={checkSources} className="tools"><input type="hidden" name="id" value={t.id} /><input type="hidden" name="only" value="" />
            <button className="btn gh" type="submit">Cek semua URL</button></form>
        </div>
        <form action={saveSources}>
          <input type="hidden" name="id" value={t.id} />
          <div className="vlist" style={{ maxHeight: 520 }}>
            {src.length === 0 && <p className="mu2">Belum ada sumber video.</p>}
            {src.map((s) => (
              <div className="vu" key={s.sourceId}>
                <div className="vh">
                  <b>{s.label}</b><span className="sev lo">{s.quality}p</span>
                  {s.status === null ? <span className="mu2">belum dicek</span>
                    : s.status === "ok" ? <span className="sev md">OK · {when(s.checkedAt)}</span>
                    : <span className="sev hi">{s.status}</span>}
                </div>
                <input className="fi" name={`u_${s.sourceId}`} defaultValue={s.url} aria-label={`URL ${s.label} ${s.quality}p`} spellCheck={false} />
              </div>
            ))}
          </div>
          {src.length > 0 && <div style={{ marginTop: 14 }}><button className="btn pri" type="submit">Simpan URL</button></div>}
        </form>
      </div>

      {t.type === "series" && (
        <div className="card" style={{ marginTop: 18 }}>
          <h2>Episode ({eps.length})</h2>
          <p className="mu2" style={{ margin: "0 0 10px" }}>Hapus satu episode beserta URL videonya. Tidak bisa dibatalkan; impor ulang bila perlu mengembalikannya.</p>
          {eps.length === 0 ? <p className="mu2">Belum ada episode.</p> : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {eps.map((e) => (
                <form key={e.number} action={deleteEpisode} style={{ display: "inline-flex", alignItems: "center", gap: 4, border: "1px solid var(--bd)", borderRadius: 10, padding: "4px 4px 4px 12px" }}>
                  <input type="hidden" name="id" value={t.id} /><input type="hidden" name="number" value={e.number} />
                  <b>Eps {e.number}</b>
                  <ConfirmButton className="btn gh" title={`Hapus episode ${e.number}`} message={`Hapus episode ${e.number} dari "${t.title}"? Tidak bisa dibatalkan.`}>Hapus</ConfirmButton>
                </form>
              ))}
            </div>
          )}
        </div>
      )}

      <form action={deleteTitle} className="card" style={{ marginTop: 18, borderColor: "var(--dt, #dc2626)" }}>
        <input type="hidden" name="id" value={t.id} />
        <h2 style={{ color: "var(--dt, #dc2626)" }}>Hapus judul</h2>
        <p className="mu2" style={{ margin: "0 0 12px" }}>
          Menghapus {t.type === "film" ? "film" : `serial beserta ${eps.length} episode`}, URL video, favorit, riwayat tonton, dan poster. Tidak bisa dibatalkan. Bila hanya ingin menyembunyikan dari situs, ubah Status menjadi Draft atau Disembunyikan.
        </p>
        <ConfirmButton className="btn pri" message={`Hapus "${t.title}" secara permanen? Semua data terkait ikut terhapus dan tidak bisa dikembalikan.`}>Hapus judul ini</ConfirmButton>
      </form>
    </>
  );
}
