import { inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/admin-auth";
import { addDays, aggregateDay, breakdown, series, totals, type Totals } from "@/lib/analytics";
import { wibDay } from "@/lib/play";
import { first, type SP } from "@/components/admin/Flash";
import { Select } from "@/components/Select";
import { Bars, Funnel, LineChart, VBars, fmtN } from "@/components/admin/Charts";

const PERIODS = { hari: "Hari ini", "7": "7 hari terakhir", "30": "30 hari terakhir", "90": "90 hari terakhir", kustom: "Rentang kustom" } as const;
type Period = keyof typeof PERIODS;
const SOURCE: Record<string, string> = { search: "Pencarian", direct: "Langsung", social: "Media sosial", other: "Situs lain" };
const DEVICE: Record<string, string> = { mobile: "Ponsel", desktop: "Desktop", tablet: "Tablet" };
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const pct = (v: number) => `${v.toFixed(v < 10 && v > 0 ? 1 : 0).replace(".", ",")}%`;
const share = (items: [string, number][], names: Record<string, string>): [string, number][] => {
  const sum = items.reduce((a, [, v]) => a + v, 0) || 1;
  return items.map(([k, v]) => [names[k] ?? k, (v / sum) * 100]);
};
const hours = (s: number) => s / 3600;
const fmtH = (h: number) => (h < 1 ? `${fmtN(Math.round(h * 60))} mnt` : h < 10 ? h.toFixed(1).replace(".", ",") : fmtN(h));
const fmtDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("id-ID", { dateStyle: "medium", timeZone: "UTC" });

function range(sp: Awaited<SP>, today: string): { p: Period; from: string; to: string } {
  // Mengisi tanggal berarti rentang kustom, apa pun pilihan periodenya.
  const p = (ISO.test(first(sp.dari)) || ISO.test(first(sp.sampai)) ? "kustom" : first(sp.p) in PERIODS ? first(sp.p) : "7") as Period;
  if (p === "hari") return { p, from: today, to: today };
  if (p === "kustom") {
    let from = first(sp.dari), to = first(sp.sampai);
    if (!ISO.test(to) || to > today) to = today;
    if (!ISO.test(from) || from > to) from = addDays(to, -6);
    if (from < addDays(to, -365)) from = addDays(to, -365);
    return { p, from, to };
  }
  return { p, from: addDays(today, -(Number(p) - 1)), to: today };
}

/* min: batas data pembanding. Di bawahnya persentase disembunyikan, karena lonjakan dari angka kecil menyesatkan. */
function Kpi({ label, now, prev, min, fmt = fmtN }: { label: string; now: number; prev: number; min: number; fmt?: (v: number) => string }) {
  const few = prev > 0 && prev < min;
  const d = prev >= min && prev > 0 ? ((now - prev) / prev) * 100 : null;
  return (
    <div className="card">
      <div className="l">{label}</div>
      <div className="v">{fmt(now)}</div>
      <div className={`d ${d !== null && d < 0 ? "dn" : "up"}`}>
        {d === null ? (few ? "Data pembanding masih sedikit" : now ? "Belum ada data pembanding" : " ") : `${d >= 0 ? "+" : ""}${d.toFixed(0)}% dari periode sebelumnya`}
      </div>
    </div>
  );
}

async function titleNames(rows: [string, number][]): Promise<[string, number][]> {
  const ids = rows.map(([k]) => Number(k)).filter(Number.isInteger);
  if (!ids.length) return [];
  const t = schema.titles;
  const names = new Map((await db.select({ id: t.id, title: t.title }).from(t).where(inArray(t.id, ids))).map((r) => [String(r.id), r.title]));
  return rows.map(([k, v]) => [names.get(k) ?? `Judul #${k} (dihapus)`, v]);
}

export default async function Analytics({ searchParams }: { searchParams: SP }) {
  await requireAdmin();
  const sp = await searchParams;
  const today = wibDay();
  // Angka hari ini dihitung ulang saat halaman dibuka; hari sebelumnya diperbarui tiap jam di latar belakang.
  await aggregateDay(today).catch((e) => console.warn("[analytics] agregasi hari ini gagal", (e as Error).message));
  const { p, from, to } = range(sp, today);
  const len = Math.round((Date.parse(to) - Date.parse(from)) / 86400e3) + 1;
  const prevTo = addDays(from, -1), prevFrom = addDays(prevTo, -(len - 1));

  const [cur, prev, trend, sources, referrers, keywords, utm, titlePlays, titleViews, catPlays, catViews, devices, hourRows, paths, bots, quotaTitles, since] = await Promise.all([
    totals(from, to), totals(prevFrom, prevTo),
    series(["visitors", "plays"], from, to),
    breakdown("source", from, to), breakdown("referrer", from, to, 8), breakdown("keyword", from, to, 8), breakdown("utm_campaign", from, to, 8),
    breakdown("title_play", from, to, 8), breakdown("title_view", from, to, 8),
    breakdown("category_play", from, to, 8), breakdown("category_view", from, to, 8),
    breakdown("device", from, to), breakdown("hour", from, to, 24), breakdown("path", from, to, 10),
    breakdown("bot", from, to, 8), breakdown("title_quota_block", from, to, 5),
    db.execute<{ d: string | null }>(sql`select min(day)::text d from analytics_daily`),
  ]);
  const g = (t: Totals, k: string) => t[k] ?? 0;
  const [popular, popularBy] = titlePlays.length ? [await titleNames(titlePlays), "pemutaran"] : [await titleNames(titleViews), "tayangan"];
  const cats = catPlays.length ? catPlays : catViews;
  const hourVals = Array.from({ length: 24 }, (_, h) => hourRows.find(([k]) => Number(k) === h)?.[1] ?? 0);
  const firstDay = since[0]?.d;
  const botTotal = bots.reduce((a, [, v]) => a + v, 0);

  return (
    <>
      <div className="pgh">
        <div>
          <h1>Analitik</h1>
          <p>Data first-party, tanpa cookie. Pengunjung unik dihitung per hari dari hash yang berganti tiap hari. {from === to ? fmtDate(from) : `${fmtDate(from)} – ${fmtDate(to)}`}.</p>
        </div>
        <form className="tools" method="get">
          <Select name="p" ariaLabel="Periode" defaultValue={p} options={Object.entries(PERIODS).map(([value, label]) => ({ value, label }))} />
          <input className="fi" type="date" name="dari" aria-label="Dari tanggal" defaultValue={p === "kustom" ? from : ""} max={today} />
          <input className="fi" type="date" name="sampai" aria-label="Sampai tanggal" defaultValue={p === "kustom" ? to : ""} max={today} />
          <button className="btn gh" type="submit">Terapkan</button>
        </form>
      </div>

      {!firstDay && <div className="note" style={{ marginBottom: 18 }}><b>Belum ada data.</b> Analitik mulai mencatat sejak fitur ini aktif. Angka akan muncul setelah ada kunjungan.</div>}

      <div className="kp">
        <Kpi label="Pengunjung" now={g(cur, "visitors")} prev={g(prev, "visitors")} min={10} />
        <Kpi label="Tayangan halaman" now={g(cur, "pageviews")} prev={g(prev, "pageviews")} min={20} />
        <Kpi label="Pemutaran" now={g(cur, "plays")} prev={g(prev, "plays")} min={10} />
        <Kpi label="Jam tonton" now={hours(g(cur, "watch_seconds"))} prev={hours(g(prev, "watch_seconds"))} min={0.5} fmt={fmtH} />
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <h2>Tren harian</h2>
        {len > 1
          ? <LineChart days={trend.days} series={[{ name: "Pengunjung", color: "var(--pr)", values: trend.values.visitors }, { name: "Pemutaran", color: "var(--pf)", values: trend.values.plays }]} />
          : <p className="mu2">Pilih rentang lebih dari satu hari untuk melihat tren. Sebaran per jam ada di bagian Jam ramai.</p>}
      </div>

      <div className="g3">
        <div className="card">
          <h2>Sumber kunjungan</h2>
          <Bars items={share(sources, SOURCE)} fmt={pct} />
          {keywords.length > 0 && <><h2 style={{ marginTop: 18 }}>Kata kunci dari referer</h2><Bars items={keywords} /></>}
          <p className="mu" style={{ fontSize: 12, marginTop: 12 }}>Sebagian besar mesin pencari menyembunyikan kata kunci. Gunakan Google Search Console untuk data kata kunci.</p>
        </div>
        <div className="card"><h2>Judul terpopuler</h2><p className="mu" style={{ fontSize: 12, marginBottom: 10 }}>Menurut {popularBy}</p><Bars items={popular} /></div>
        <div className="card"><h2>Kategori terpopuler</h2><p className="mu" style={{ fontSize: 12, marginBottom: 10 }}>Menurut {catPlays.length ? "pemutaran" : "tayangan"}</p><Bars items={cats} /></div>
      </div>

      <div className="g2">
        <div className="card">
          <h2>Corong konversi</h2>
          <Funnel steps={[
            ["Pengunjung", g(cur, "visitors")],
            ["Daftar akun", g(cur, "signups")],
            ["Kuota habis", g(cur, "quota_block_visitors")],
            ["Mulai checkout", g(cur, "checkout_visitors")],
            ["Bayar", g(cur, "purchases")],
          ]} />
          <p className="mu" style={{ fontSize: 12, marginTop: 12 }}>
            Pendapatan: <b>Rp {fmtN(g(cur, "revenue"))}</b>. Klik ke halaman Premium: {fmtN(g(cur, "upgrade_click"))}. Tertahan batas episode gratis: {fmtN(g(cur, "episode_wall"))}.
          </p>
        </div>
        <div className="card">
          <h2>Perangkat</h2>
          <Bars items={share(devices, DEVICE)} fmt={pct} />
          <h2 style={{ marginTop: 18 }}>Jam ramai (WIB)</h2>
          <VBars values={hourVals} labels={hourVals.map((_, i) => String(i))} label="Tayangan halaman per jam (WIB)" height={150} />
        </div>
      </div>

      <div className="g3">
        <div className="card"><h2>Halaman teratas</h2><Bars items={paths} /></div>
        <div className="card">
          <h2>Situs perujuk</h2><Bars items={referrers} empty="Belum ada kunjungan dari situs lain." />
          {utm.length > 0 && <><h2 style={{ marginTop: 18 }}>Kampanye (UTM)</h2><Bars items={utm} /></>}
        </div>
        <div className="card">
          <h2>Kunjungan crawler</h2>
          <p className="mu" style={{ fontSize: 12, marginBottom: 10 }}>{fmtN(botTotal)} kunjungan, tidak dihitung sebagai pengunjung.</p>
          <Bars items={bots} empty="Belum ada kunjungan crawler." />
          {quotaTitles.length > 0 && <><h2 style={{ marginTop: 18 }}>Judul pemicu kuota habis</h2><Bars items={await titleNames(quotaTitles)} /></>}
        </div>
      </div>
    </>
  );
}
