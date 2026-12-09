import Link from "next/link";
import { and, count, eq, isNull, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ADMIN_PATH, requireAdmin } from "@/lib/admin-auth";
import { SITE_URL } from "@/lib/config";
import { fillPattern, getSeo } from "@/lib/seo";
import { saveSeo } from "../../actions";
import { Flash, first, type SP } from "@/components/admin/Flash";

export default async function SeoPage({ searchParams }: { searchParams: SP }) {
  await requireAdmin();
  const sp = await searchParams;
  const seo = await getSeo();
  const t = schema.titles;
  const pub = eq(t.status, "published");
  const [h] = await db.select({
    total: count(),
    noSyn: count(sql`case when coalesce(trim(${t.overview}), '') = '' then 1 end`),
    noPoster: count(sql`case when ${t.posterPath} is null then 1 end`),
    noDate: count(sql`case when ${t.releaseDate} is null then 1 end`),
    noCast: count(sql`case when jsonb_array_length(${t.cast}) = 0 then 1 end`),
  }).from(t).where(pub);
  const [ex] = await db.select({ title: t.title, year: t.year, category: t.category, type: t.type }).from(t).where(pub).limit(1);
  const sample = ex ?? { title: "Contoh Judul", year: 2026, category: "Drama Korea", type: "series" as const };
  const weak = await db.select({ id: t.id, title: t.title }).from(t)
    .where(and(pub, or(sql`coalesce(trim(${t.overview}), '') = ''`, isNull(t.posterPath)))).limit(10);

  const kpi: [string, number, boolean][] = [
    ["Artikel terbit", h.total, false], ["Tanpa sinopsis", h.noSyn, true], ["Tanpa poster", h.noPoster, true],
    ["Tanpa pemeran", h.noCast, true], ["Tanpa tanggal rilis", h.noDate, true],
  ];
  return (
    <>
      <div className="pgh"><div><h1>SEO</h1><p>Satu judul = satu artikel. Pengaturan di sini berlaku untuk seluruh situs.</p></div></div>
      <Flash ok={first(sp.ok)} err={first(sp.err)} />

      <div className="kp">
        {kpi.map(([l, v, warn]) => (
          <div className="card" key={l}><div className="l">{l}</div><div className="v" style={warn && v > 0 ? { color: "var(--dt)" } : undefined}>{v}</div></div>
        ))}
      </div>
      <div className="card" style={{ marginBottom: 18 }}>
        <h2>Kesehatan artikel</h2>
        {weak.length > 0 && (
          <p className="mu2" style={{ margin: 0 }}>Perlu dilengkapi: {weak.map((w, i) => (
            <span key={w.id}>{i > 0 && ", "}<Link href={`${ADMIN_PATH}/katalog/${w.id}`} style={{ color: "var(--ln)" }}>{w.title}</Link></span>
          ))}{h.noSyn + h.noPoster > weak.length ? ", …" : ""}</p>
        )}
        <p className="mu2" style={{ margin: "12px 0 0" }}>
          Sitemap: <a href={`${SITE_URL}/sitemap.xml`} target="_blank" rel="noopener" style={{ color: "var(--ln)" }}>{SITE_URL}/sitemap.xml</a> ·
          robots.txt: <a href={`${SITE_URL}/robots.txt`} target="_blank" rel="noopener" style={{ color: "var(--ln)" }}>{SITE_URL}/robots.txt</a>.
          Setiap artikel sudah memuat meta title dan description, canonical, Open Graph, dan data terstruktur (JSON-LD TVSeries/Movie dan breadcrumb).
        </p>
      </div>

      <form action={saveSeo}>
        <div className="card" style={{ marginBottom: 18 }}>
          <h2>Integrasi Google dan Bing</h2>
          <div className="fgrid">
            <label className="fr">Google Analytics 4 (Measurement ID)
              <input className="fi" name="ga4" defaultValue={seo["seo.ga4_id"]} placeholder="G-XXXXXXXXXX" maxLength={20} />
              <small>Google Analytics → Admin → Aliran data → Web → Measurement ID. Kosongkan untuk mematikan. Tidak dipasang di dashboard admin.</small></label>
            <label className="fr">Google Search Console (verifikasi)
              <input className="fi" name="google" defaultValue={seo["seo.google_verification"]} placeholder='Tempel tag meta atau kodenya saja' maxLength={300} />
              <small>Search Console → Tambah properti → Awalan URL {SITE_URL} → metode Tag HTML. Setelah terverifikasi, kirim sitemap di menu Sitemap.</small></label>
            <label className="fr">Bing Webmaster Tools (verifikasi)
              <input className="fi" name="bing" defaultValue={seo["seo.bing_verification"]} placeholder="Tempel tag meta msvalidate.01 atau kodenya" maxLength={300} />
              <small>Opsional. Bing juga bisa mengimpor data langsung dari Search Console.</small></label>
          </div>
        </div>

        <div className="card" style={{ marginBottom: 18 }}>
          <h2>Judul dan deskripsi</h2>
          <div className="fgrid">
            <label className="fr">Judul beranda <input className="fi" name="home_title" defaultValue={seo["seo.home_title"]} maxLength={70} required />
              <small>Disarankan maksimal 60 karakter.</small></label>
            <label className="fr">Pola judul artikel <input className="fi" name="title_pattern" defaultValue={seo["seo.title_pattern"]} maxLength={70} required />
              <small>Variabel: {"{judul}"} {"{tahun}"} {"{kategori}"} {"{jenis}"} {"{label}"} (label kategori singkat, misalnya Drakor; dilepas bila title lebih dari 62 karakter). Contoh: “{fillPattern(seo["seo.title_pattern"], sample)} | PojokDrama”.</small></label>
          </div>
          <label className="fr" style={{ marginTop: 14 }}>Deskripsi beranda
            <textarea name="home_description" defaultValue={seo["seo.home_description"]} rows={2} maxLength={300} required />
            <small>Disarankan 120 sampai 155 karakter.</small></label>
          <label className="fr" style={{ marginTop: 14 }}>Deskripsi artikel bila sinopsis kosong
            <textarea name="desc_pattern" defaultValue={seo["seo.desc_pattern"]} rows={2} maxLength={300} required />
            <small>Deskripsi artikel selalu diawali “Nonton {"{kategori} {judul} ({tahun})"} sub indo” dan jumlah episode, lalu sinopsis. Kalimat pola ini (setelah kalimat pertama) dipakai bila sinopsis kosong. Contoh: “{fillPattern(seo["seo.desc_pattern"], sample)}”.</small></label>
        </div>
        <button className="btn pri" type="submit">Simpan pengaturan SEO</button>
      </form>
    </>
  );
}
