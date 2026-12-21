import { cache } from "react";
import { and, asc, count, desc, eq, ilike, inArray, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { CATEGORIES, type Category } from "@/db/schema";
import { COUNTRY_HUBS, countryHubKey, countryHubMatches, genresOfTags } from "./hubs";

const { titles, episodes } = schema;

export type TitleCard = {
  id: number;
  slug: string;
  type: "film" | "series";
  title: string;
  year: number;
  category: Category;
  hue: number;
  /** URL poster WebP di server kita, null = pakai poster pengganti berwarna. */
  poster: string | null;
  runtimeMinutes: number | null;
  seriesState: "ongoing" | "complete" | null;
  totalEpisodes: number | null;
  releasedEpisodes: number;
  isNew: boolean;
};

const NEW_DAYS = 14;

export const posterSrc = (p: string | null | undefined) => (p ? `/poster/${p}` : null);

export function titleHref(t: { type: "film" | "series"; slug: string }, ep?: number) {
  return `/${t.type}/${t.slug}${ep && t.type === "series" ? `?ep=${ep}` : ""}`;
}

type Row = typeof titles.$inferSelect & { released: number };

/** Label "Baru": 14 hari sejak tanggal rilis (bila ada di berkas impor), selain itu sejak terbit di situs. */
function isNewTitle(r: { releaseDate: string | null; publishedAt: Date | null }) {
  const ref = r.releaseDate ? new Date(`${r.releaseDate}T00:00:00+07:00`) : r.publishedAt;
  return !!ref && Date.now() - ref.getTime() < NEW_DAYS * 86400e3;
}

/** Urutan dasar (serial unggulan, pencarian, judul terkait) dan penentu akhir: terakhir terbit di situs lebih dulu. */
const newestFirst = [desc(titles.publishedAt), desc(titles.id)];

/** Khusus "Baru Tayang": judul bertanggal rilis lebih dulu (rilis terbaru di depan), lalu judul tanpa
    tanggal rilis menurut waktu terbit di situs. */
const releasedFirst = [sql`${titles.releaseDate} desc nulls last`, ...newestFirst];

/** Urutan daftar film, kategori, dan katalog: tahun terbaru di depan, lalu tanggal rilis, lalu waktu terbit di situs
    sebagai penentu bila tahunnya sama. Serial yang masih tayang (ongoing) tetap didahulukan agar tidak bergeser. */
const yearFirst = [desc(titles.year), sql`${titles.releaseDate} desc nulls last`, ...newestFirst];
const listOrder = [sql`(${titles.type} = 'series' and ${titles.seriesState} = 'ongoing') desc`, ...yearFirst];

function toCard(r: Row): TitleCard {
  return {
    id: r.id, slug: r.slug, type: r.type, title: r.title, year: r.year, category: r.category,
    hue: r.posterHue ?? (r.id * 47) % 360,
    poster: posterSrc(r.posterPath),
    runtimeMinutes: r.runtimeMinutes, seriesState: r.seriesState, totalEpisodes: r.totalEpisodes,
    releasedEpisodes: Number(r.released),
    isNew: isNewTitle(r),
  };
}

// Kolom harus dikualifikasi manual: di dalam subquery, ${titles.id} tercetak sebagai "id" dan merujuk ke episodes.id.
const releasedSql = sql<number>`(select count(*)::int from episodes e where e.title_id = "titles"."id" and e.status = 'ok')`.as("released");
/** Terbit (semua kategori): dipakai halaman judul, hitungan kategori, dan daftar 18+ yang sengaja dibuka. */
const publishedAny = eq(titles.status, "published");
/** Daftar umum (beranda, pencarian, hub, judul terkait) tidak menampilkan kategori 18+. */
const published = and(publishedAny, ne(titles.category, "18+"));

async function select(where: ReturnType<typeof and> | undefined, order: ReturnType<typeof desc>[], limit?: number, offset = 0) {
  const q = db.select({ t: titles, released: releasedSql }).from(titles).where(where).orderBy(...order);
  const rows = await (limit ? q.limit(limit).offset(offset) : q);
  return rows.map((r) => toCard({ ...r.t, released: r.released }));
}

/** Judul terbaru semua jenis (film, serial, variety) untuk baris "Baru Tayang" di beranda. */
export const latestTitles = (n = 14) => select(published, releasedFirst, n);
export const latestFilms = (n = 14) => select(and(published, eq(titles.type, "film")), yearFirst, n);
export const latestSeries = (n = 14) => select(and(published, eq(titles.type, "series")), listOrder, n);
export const byCategory = (c: Category, n = 14) => select(and(published, eq(titles.category, c)), listOrder, n);

export async function featuredSeries() {
  const [r] = await db.select({ t: titles, released: releasedSql }).from(titles)
    .where(and(published, eq(titles.type, "series")))
    .orderBy(sql`(${titles.seriesState} = 'ongoing') desc`, ...newestFirst).limit(1);
  return r ? { card: toCard({ ...r.t, released: r.released }), overview: r.t.overview ?? "" } : null;
}

export type CatalogFilters = {
  category?: Category; q?: string; tipe?: "film" | "series"; status?: "ongoing" | "complete"; tahun?: number; genre?: string;
  /** Halaman hub genre: judul yang punya salah satu tag ini (tanpa beda huruf besar/kecil). */
  anyTags?: string[];
  /** Syarat tambahan untuk hub genre gabungan: juga punya salah satu tag ini. */
  alsoTags?: string[];
};

/** Kondisi "punya salah satu tag" tanpa beda huruf besar/kecil ("mystery" dan "Mystery"). */
const hasAnyTag = (tags: string[]) =>
  sql`exists (select 1 from jsonb_array_elements_text(${titles.tags}) x where lower(x) in (${sql.join(tags.map((t) => sql`${t.toLowerCase()}`), sql`, `)}))`;

/** Judul per halaman katalog. Katalog utuh dalam satu halaman sempat 468 KB HTML dengan 386 poster (audit SEO). */
export const CATALOG_PAGE_SIZE = 48;

/** Satu halaman katalog (page mulai 1) beserta jumlah total judul yang cocok. */
export async function listTitles(opts: CatalogFilters & { page?: number }) {
  // 18+ hanya tampil bila kategorinya dipilih langsung (halaman itu dijaga gerbang usia).
  const conds = [opts.category === "18+" ? publishedAny : published];
  if (opts.category) conds.push(eq(titles.category, opts.category));
  if (opts.q) conds.push(ilike(titles.title, `%${opts.q.replace(/[%_\\]/g, "\\$&")}%`));
  if (opts.tipe) conds.push(eq(titles.type, opts.tipe));
  if (opts.status) conds.push(eq(titles.seriesState, opts.status));
  if (opts.tahun) conds.push(eq(titles.year, opts.tahun));
  if (opts.genre) conds.push(sql`${titles.tags} @> ${JSON.stringify([opts.genre])}::jsonb`);
  if (opts.anyTags?.length) conds.push(hasAnyTag(opts.anyTags));
  if (opts.alsoTags?.length) conds.push(hasAnyTag(opts.alsoTags));
  const where = and(...conds);
  const page = Math.max(1, opts.page ?? 1);
  const [items, [{ n }]] = await Promise.all([
    select(where, listOrder, CATALOG_PAGE_SIZE, (page - 1) * CATALOG_PAGE_SIZE),
    db.select({ n: count() }).from(titles).where(where),
  ]);
  return { items, total: Number(n), page, pages: Math.max(1, Math.ceil(Number(n) / CATALOG_PAGE_SIZE)) };
}

/** Jumlah judul per kategori untuk satu hub (genre, tahun, atau status), untuk teks pengantar hub. */
export async function hubBreakdown(opts: Pick<CatalogFilters, "anyTags" | "tahun" | "status">) {
  const conds = [published];
  if (opts.status) conds.push(eq(titles.seriesState, opts.status));
  if (opts.tahun) conds.push(eq(titles.year, opts.tahun));
  if (opts.anyTags?.length) conds.push(hasAnyTag(opts.anyTags));
  const rows = await db.select({ category: titles.category, n: count() }).from(titles).where(and(...conds)).groupBy(titles.category);
  return rows.map((r) => ({ category: r.category as string, n: Number(r.n) }));
}

/** Jumlah judul tiap hub: dipakai footer, halaman /genre, dan sitemap (hub kosong atau tipis tidak ditautkan). */
export const hubCounts = cache(async () => {
  const rows = await db.select({ tags: titles.tags, year: titles.year, state: titles.seriesState, category: titles.category }).from(titles).where(published);
  const genres: Record<string, number> = {}, years: Record<number, number> = {}, countryHubs: Record<string, number> = {};
  let ongoing = 0, complete = 0;
  for (const r of rows) {
    for (const g of genresOfTags(r.tags)) genres[g.slug] = (genres[g.slug] ?? 0) + 1;
    for (const h of COUNTRY_HUBS) if (countryHubMatches(h, r.category, r.tags)) countryHubs[countryHubKey(h)] = (countryHubs[countryHubKey(h)] ?? 0) + 1;
    years[r.year] = (years[r.year] ?? 0) + 1;
    if (r.state === "ongoing") ongoing++; else if (r.state === "complete") complete++;
  }
  return { genres, years, ongoing, complete, countryHubs };
});

/** Pilihan chip filter katalog: genre terbanyak dan tahun terbaru yang benar-benar ada isinya. */
export async function catalogFacets() {
  const [g, y] = await Promise.all([
    db.execute(sql`select tag, count(*)::int as n from titles, jsonb_array_elements_text(tags) as tag where status = 'published' and category <> '18+' group by tag order by n desc, tag limit 14`),
    db.select({ y: titles.year }).from(titles).where(published).groupBy(titles.year).orderBy(desc(titles.year)).limit(8),
  ]);
  return {
    genres: (g as unknown as { tag: string }[]).map((r) => r.tag),
    years: (y as { y: number }[]).map((r) => r.y),
  };
}

export type Mini = { id: number; href: string; title: string; poster: string | null; hue: number; sub: string; year: number; category: string };
export const toMini = (t: TitleCard, ep?: number): Mini => ({ id: t.id, href: titleHref(t, ep), title: t.title, poster: t.poster, hue: t.hue, sub: posterSub(t), year: t.year, category: t.category });

/** Saran pencarian cepat (judul diawali kata kunci lebih dulu, lalu yang memuatnya). */
export async function searchSuggest(q: string, n = 6) {
  const like = q.replace(/[%_\\]/g, "\\$&");
  const rows = await db.select({ t: titles, released: releasedSql }).from(titles)
    .where(and(published, ilike(titles.title, `%${like}%`)))
    .orderBy(sql`(${titles.title} ilike ${like + "%"}) desc`, ...newestFirst).limit(n);
  return rows.map((r) => toCard({ ...r.t, released: r.released }));
}

/** Judul mirip: kategori sama, diurutkan menurut jumlah genre yang sama. */
export async function similarTitles(id: number, n = 14) {
  const [t] = await db.select({ category: titles.category, tags: titles.tags }).from(titles).where(eq(titles.id, id)).limit(1);
  if (!t) return [];
  const overlap = sql`(select count(*) from jsonb_array_elements_text(${titles.tags}) x where x in (select jsonb_array_elements_text(${JSON.stringify(t.tags)}::jsonb)))`;
  return select(and(published, eq(titles.category, t.category), sql`${titles.id} <> ${id}`), [sql`${overlap} desc`, ...newestFirst], n);
}

/** Judul paling banyak diputar 7 hari terakhir (sesi yang kuotanya tidak dikembalikan). */
export async function popularThisWeek(n = 14) {
  const ps = schema.playSessions;
  const rows = await db.select({ id: ps.titleId, c: sql<number>`count(*)::int` }).from(ps)
    .where(sql`${ps.startedAt} > now() - interval '7 days' and ${ps.quotaState} <> 'released'`)
    .groupBy(ps.titleId).orderBy(sql`count(*) desc`).limit(n);
  return rows.length >= 4 ? cardsByIds(rows.map((r) => r.id)) : [];
}

export async function categoryCounts(): Promise<Record<Category, number>> {
  const rows = await db.select({ c: titles.category, n: count() }).from(titles).where(publishedAny).groupBy(titles.category);
  const out = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>;
  for (const r of rows) out[r.c] = r.n;
  return out;
}

/** Di-cache per permintaan: dipakai generateMetadata dan halaman sekaligus. */
export const getTitle = cache(async (type: "film" | "series", slug: string) => {
  const [t] = await db.select().from(titles).where(and(publishedAny, eq(titles.type, type), eq(titles.slug, slug))).limit(1);
  if (!t) return null;
  const eps = t.type === "series"
    ? await db.select({ number: episodes.number, label: episodes.label }).from(episodes).where(and(eq(episodes.titleId, t.id), eq(episodes.status, "ok"))).orderBy(asc(episodes.number))
    : [];
  const labels: Record<number, string> = {};
  for (const e of eps) if (e.label) labels[e.number] = e.label;
  return { title: t, episodes: eps.map((e) => e.number), labels };
});

export async function relatedTitles(t: { id: number; category: Category }, n = 8) {
  return select(and(published, eq(titles.category, t.category), sql`${titles.id} <> ${t.id}`), newestFirst, n);
}

export async function allPublishedForSitemap() {
  // lastmod = perubahan isi terakhir: waktu terbit atau episode terbaru ditambahkan, mana yang lebih akhir.
  const lastEp = sql`(select max(e.created_at) from episodes e where e.title_id = "titles"."id")`;
  return db.select({ type: titles.type, slug: titles.slug, at: sql<Date>`greatest(coalesce(${titles.publishedAt}, ${titles.createdAt}), ${lastEp})`.mapWith(titles.createdAt), poster: titles.posterPath })
    .from(titles).where(published);
}

export function isCategory(v: string | undefined): v is Category {
  return !!v && (CATEGORIES as readonly string[]).includes(v);
}

export function posterSub(t: TitleCard) {
  if (t.type === "film") return `${t.year}${t.runtimeMinutes ? ` · ${t.runtimeMinutes} mnt` : ""}`;
  if (t.seriesState === "ongoing") return `${t.year} · Eps ${t.releasedEpisodes}/${t.totalEpisodes ?? "?"}`;
  return `${t.year} · ${t.totalEpisodes ?? t.releasedEpisodes} episode`;
}

/** Kartu judul terbit untuk daftar id, urutan mengikuti `ids` (dipakai riwayat dan favorit). */
export async function cardsByIds(ids: number[], adult = false): Promise<TitleCard[]> {
  if (!ids.length) return [];
  const rows = await select(and(adult ? publishedAny : published, inArray(titles.id, ids)), [asc(titles.id)]);
  const map = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => map.get(id)).filter((x): x is TitleCard => !!x);
}

/** True bila URL origin 480 dan 720 untuk film/episode ini sama (atau hanya ada satu): pilihan kualitas disembunyikan. */
export async function singleQuality(titleId: number, type: "film" | "series", ep: number): Promise<boolean> {
  const m = schema.mediaSources;
  const rows = type === "film"
    ? await db.select({ q: m.quality, u: m.originUrl }).from(m).where(eq(m.titleId, titleId))
    : await db.select({ q: m.quality, u: m.originUrl }).from(m).innerJoin(episodes, eq(episodes.id, m.episodeId))
      .where(and(eq(episodes.titleId, titleId), eq(episodes.number, ep), eq(episodes.status, "ok")));
  const u480 = rows.find((r) => r.q === "480")?.u, u720 = rows.find((r) => r.q === "720")?.u;
  return !u480 || !u720 || u480.trim() === u720.trim();
}
