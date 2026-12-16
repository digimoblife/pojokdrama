import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Category, EpisodeStatus } from "@/db/schema";
import { COUNTRY_BY_CATEGORY, categoryMap, cleanKategori } from "@/lib/import";
import { uniqueSlug, type Tx } from "@/lib/import-commit";
import { cleanTitle } from "@/lib/title-clean";
import type { EpisodeIn, SyncIn, TitleIn } from "./payload";
import type { Mode } from "./config";

/* Inti sinkronisasi katalog: buildPlan (hanya membaca, dipakai preview dan shadow) dan applyPlan (menulis,
   satu transaksi per judul, mencatat langkah balik untuk rollback). Tidak bergantung pada Next/HTTP. */

const { titles, episodes, mediaSources, titleExternalIds } = schema;
type TitleRow = typeof titles.$inferSelect;

const HTTP = /^https?:\/\//i;
const MP4 = /\.mp4(\?.*)?$/i;
const END_LABEL = /(^|\s|-)(end|final|finale|tamat)\b/i;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

export type Change = { type: string; source_slug: string; title_id?: number; episode_label?: string; fields?: string[]; note?: string };
export type Conflict = {
  code: string; source_slug: string; episode_label?: string; message: string;
  candidates?: { id: number; title: string; year: number; category: string; slug: string }[];
};
export type Decision = { source_slug: string; link: "mapped" | "auto_exact" | "new" | "blocked"; publish: boolean; status?: "published" | "draft"; quarantine_reason: string | null; gate_reasons: string[] };

type Src = { id: number; url: string };
export type EpOp =
  | { kind: "create"; label: string; storeLabel: string | null; number: number; status: EpisodeStatus; freeAt: Date | null; releasedAt: Date | null; u4: string; u7: string }
  | { kind: "update"; id: number; label: string; set: { status?: EpisodeStatus; freeAt?: Date | null; releasedAt?: Date | null }; before: { status: EpisodeStatus; freeAt: Date | null; releasedAt: Date | null };
      urls: { q: "480" | "720"; url: string; src?: Src }[]; fields: string[] }
  | { kind: "unchanged"; label: string };

export type Item = {
  slug: string; kind: "film" | "series"; film: { urls: { q: "480" | "720"; url: string; src?: Src }[] } | null; in: TitleIn; link: "mapped" | "auto_exact" | "new" | "blocked";
  existing: TitleRow | null; title: string; category: Category; tags: string[]; mapping: boolean;
  patch: Record<string, unknown>; patchFields: string[];
  eps: EpOp[]; okAfter: number; state: "ongoing" | "complete" | null; total: number | null;
  publish: boolean; quarantine: string | null; gate: string[]; poster: "none" | "queued" | "unchanged"; hasConflict: boolean;
};
export type Plan = {
  source: string; items: Item[]; changes: Change[]; conflicts: Conflict[]; warnings: string[];
  decisions: Decision[]; summary: Summary;
};
export type Summary = {
  titles_created: number; titles_updated: number; titles_unchanged: number; titles_blocked: number;
  titles_published: number; titles_quarantined: number;
  episodes_created: number; episodes_updated: number; unchanged: number; conflicts: number;
};

const sameDate = (a: Date | null, b: Date | null) => (a?.getTime() ?? null) === (b?.getTime() ?? null);
const sameJson = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const ALIAS: Record<string, Category> = {
  "variety": "Variety Show", "variety show": "Variety Show", "reality": "Variety Show", "reality show": "Variety Show",
  "talk show": "Variety Show", "game show": "Variety Show", "tv show": "Variety Show", "acara tv": "Variety Show", "show": "Variety Show",
  "runningman": "Running Man",
};
const FILM_WORDS = new Set(["film", "movie", "movies", "feature film"]);
const DRAMA_WORDS = new Set(["drama", "series", "serial", "tv series"]);
const COUNTRY: Record<string, string> = {
  korea: "Korea", korean: "Korea", "south korea": "Korea", "korea selatan": "Korea", "k-drama": "Korea", kdrama: "Korea",
  china: "China", chinese: "China", tiongkok: "China", "c-drama": "China", cdrama: "China", mainland: "China",
  japan: "Jepang", japanese: "Jepang", jepang: "Jepang", "j-drama": "Jepang", jdrama: "Jepang",
  thailand: "Thailand", thai: "Thailand", "thai drama": "Thailand",
};

/** Tentukan jenis (film/serial) dan kategori. Kategori resmi cocok persis; alias umum (Variety, Reality, Movie)
    dan pasangan kata umum + negara (Movie + Korea = Film Korea) dikenali; selain itu "Lainnya". */
function resolveCategory(t: TitleIn): { kind: "film" | "series"; category: Category; tags: string[]; unknown: boolean } {
  const cm = categoryMap();
  const tokens = cleanKategori(t.categories.join("|")).tokens;
  const low = (x: string) => x.toLowerCase();
  const direct = tokens.filter((x) => cm.has(low(x)));
  const alias = tokens.filter((x) => ALIAS[low(x)]);
  const filmWord = tokens.some((x) => FILM_WORDS.has(low(x)));
  const dramaWord = tokens.some((x) => DRAMA_WORDS.has(low(x)));
  const countryTok = tokens.map((x) => COUNTRY[low(x)]).find(Boolean) ?? (t.country ? COUNTRY[low(t.country)] ?? null : null);
  let category: Category | null = direct.length ? cm.get(low(direct[0]))! : alias.length ? ALIAS[low(alias[0])] : null;
  const kind: "film" | "series" = t.type ?? ((category?.startsWith("Film ") || (!category && filmWord)) ? "film" : "series");
  if (!category && countryTok) {
    if (kind === "film") category = cm.get(`film ${countryTok.toLowerCase()}`) ?? null;
    else if (dramaWord || !filmWord) category = cm.get(`drama ${countryTok.toLowerCase()}`) ?? null;
  }
  const known = new Set<string>([...direct, ...alias].map(low));
  const tags = tokens.filter((x) => !known.has(low(x)) && !FILM_WORDS.has(low(x)) && !DRAMA_WORDS.has(low(x)) && !COUNTRY[low(x)] && !/^\d{4}$/.test(x));
  return { kind, category: category ?? ("Lainnya" as Category), tags, unknown: !category };
}

type Cand = { id: number; title: string; year: number; category: string; slug: string; type: string };
function similar(a: string, b: string): boolean {
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  return s.length >= 6 && l.includes(s);
}

/** Bangun rencana sinkronisasi. Hanya membaca database. */
export async function buildPlan(input: SyncIn, mode: Mode): Promise<Plan> {
  const plan: Plan = {
    source: input.source, items: [], changes: [], conflicts: [], warnings: [], decisions: [],
    summary: { titles_created: 0, titles_updated: 0, titles_unchanged: 0, titles_blocked: 0, titles_published: 0, titles_quarantined: 0, episodes_created: 0, episodes_updated: 0, unchanged: 0, conflicts: 0 },
  };
  const slugs = input.titles.map((t) => t.sourceSlug);
  const mapped = slugs.length
    ? await db.select({ slug: titleExternalIds.sourceSlug, t: titles }).from(titleExternalIds)
        .innerJoin(titles, eq(titles.id, titleExternalIds.titleId))
        .where(and(eq(titleExternalIds.source, input.source), inArray(titleExternalIds.sourceSlug, slugs)))
    : [];
  const mappedBy = new Map(mapped.map((m) => [m.slug, m.t]));
  const years = [...new Set(input.titles.map((t) => t.year))];
  const pool: Cand[] = years.length
    ? await db.select({ id: titles.id, title: titles.title, year: titles.year, category: titles.category, slug: titles.slug, type: titles.type }).from(titles)
        .where(sql`${titles.year} between ${Math.min(...years) - 1} and ${Math.max(...years) + 1}`)
    : [];

  for (const t of input.titles) {
    const item = await planTitle(input.source, t, mode, mappedBy.get(t.sourceSlug) ?? null, pool, plan);
    plan.items.push(item);
  }
  for (const c of plan.conflicts) void c;
  plan.summary.conflicts = plan.conflicts.length;
  return plan;
}

async function planTitle(source: string, t: TitleIn, mode: Mode, mappedRow: TitleRow | null, pool: Cand[], plan: Plan): Promise<Item> {
  const conflict = (c: Omit<Conflict, "source_slug">) => { plan.conflicts.push({ source_slug: t.sourceSlug, ...c }); };
  const title = cleanTitle(t.title, t.year);
  const { kind, category, tags, unknown } = resolveCategory(t);
  const item: Item = {
    slug: t.sourceSlug, kind, film: null, in: t, link: "blocked", existing: null, title, category, tags, mapping: false, patch: {}, patchFields: [],
    eps: [], okAfter: 0, state: null, total: t.totalEpisodes, publish: false, quarantine: null, gate: [], poster: "none", hasConflict: false,
  };
  const block = (c: Omit<Conflict, "source_slug">) => { conflict(c); item.hasConflict = true; item.link = "blocked"; plan.summary.titles_blocked++; plan.decisions.push({ source_slug: t.sourceSlug, link: "blocked", publish: false, quarantine_reason: c.message, gate_reasons: [c.code] }); return item; };

  if (kind === "series" && category.startsWith("Film ")) return block({ code: "TYPE_CATEGORY_MISMATCH", message: `Kategori ${category} hanya untuk film; kirim type "film" atau pakai kategori serial` });
  if (kind === "film" && t.episodes.length > 1) return block({ code: "VALIDATION_ERROR", message: "Film tidak punya episode; kirim url_480/url_720 di level judul, atau satu episode saja" });

  // 1) Identitas: pemetaan sumber, lalu kecocokan persis, lalu kandidat mirip.
  let existing = mappedRow;
  if (existing && existing.type !== kind) return block({ code: "TYPE_MISMATCH", message: `Judul katalog #${existing.id} bertipe ${existing.type}, payload bertipe ${kind}`, candidates: [{ id: existing.id, title: existing.title, year: existing.year, category: existing.category, slug: existing.slug }] });
  if (existing) item.link = "mapped";
  else {
    const [exact] = await db.select().from(titles).where(and(eq(titles.title, title), eq(titles.year, t.year), eq(titles.category, category), eq(titles.type, kind))).limit(1);
    if (exact) {
      const [other] = await db.select().from(titleExternalIds).where(and(eq(titleExternalIds.titleId, exact.id), eq(titleExternalIds.source, source))).limit(1);
      if (other && other.sourceSlug !== t.sourceSlug) {
        return block({ code: "SOURCE_MISMATCH", message: `Judul katalog #${exact.id} sudah dipetakan ke ${source}:${other.sourceSlug}, bukan ${t.sourceSlug}`, candidates: [{ id: exact.id, title: exact.title, year: exact.year, category: exact.category, slug: exact.slug }] });
      }
      existing = exact; item.link = "auto_exact"; item.mapping = true;
    } else {
      const cands = pool.filter((c) => c.type === kind && Math.abs(c.year - t.year) <= 1 && (similar(c.title, title) || (t.originalTitle != null && similar(c.title, t.originalTitle))));
      if (cands.length) {
        return block({ code: "possible_duplicate", message: `Judul mirip dengan ${cands.length} judul di katalog; tautkan lewat pemetaan atau perbaiki datanya`, candidates: cands.slice(0, 5) });
      }
      item.link = "new";
    }
  }
  item.existing = existing;

  // 2a) Film: satu pasang URL milik judul, tanpa episode.
  const isFilm = kind === "film";
  if (isFilm) {
    const one = t.episodes[0];
    let f4 = t.url480, f7 = t.url720;
    if (!f4 && !f7 && one) {
      if (one.status === "ok") { f4 = one.url480; f7 = one.url720; } else plan.warnings.push(`${t.sourceSlug}: status episode "${one.status}" pada film diabaikan`);
    }
    const urlErr = [f4, f7].filter(Boolean).find((u) => !HTTP.test(u) || /\s/.test(u) || !MP4.test(u));
    if (urlErr) { conflict({ code: "INVALID_URL", message: "URL video harus http(s) dan berkas .mp4" }); item.hasConflict = true; }
    else {
      if (!f4) f4 = f7;
      if (!f7) f7 = f4;
      const exSrcs = existing ? await db.select().from(mediaSources).where(eq(mediaSources.titleId, existing.id)) : [];
      const urls: { q: "480" | "720"; url: string; src?: Src }[] = [];
      if (f4) for (const [q, u] of [["480", f4], ["720", f7]] as const) {
        const cur = exSrcs.find((m) => m.quality === q);
        if (!cur || cur.originUrl !== u) { urls.push({ q, url: u, src: cur ? { id: cur.id, url: cur.originUrl } : undefined }); if (existing) item.patchFields.push(`url_${q}`); }
      }
      item.film = { urls };
      item.okAfter = f4 || exSrcs.length ? 1 : 0;
      if (existing && urls.length) plan.summary.episodes_updated++;
    }
    if (t.totalEpisodes != null || t.schedule || t.availableEpisodes != null) plan.warnings.push(`${t.sourceSlug}: total_episodes, available_episodes, dan schedule diabaikan untuk film`);
  }

  // 2) Episode.
  const exEps = existing && !isFilm ? await db.select().from(episodes).where(eq(episodes.titleId, existing.id)) : [];
  const exSrc = new Map<number, Map<string, Src>>();
  if (exEps.length) {
    const ms = await db.select().from(mediaSources).where(inArray(mediaSources.episodeId, exEps.map((e) => e.id)));
    for (const m of ms) {
      if (m.episodeId == null) continue;
      if (!exSrc.has(m.episodeId)) exSrc.set(m.episodeId, new Map());
      exSrc.get(m.episodeId)!.set(m.quality, { id: m.id, url: m.originUrl });
    }
  }
  const byLabel = new Map(exEps.map((e) => [(e.label ?? String(e.number)).toLowerCase(), e]));
  const byNumber = new Map(exEps.map((e) => [e.number, e]));
  const usedNumbers = new Set<number>();
  let waiting = false;
  const okFinal: { label: string; number: number }[] = [];
  const okNumbers = new Set<number>(exEps.filter((e) => e.status === "ok").map((e) => e.number));
  for (const e of exEps) if (e.status === "ok" && END_LABEL.test(e.label ?? "")) okFinal.push({ label: e.label!, number: e.number });

  const sorted = isFilm ? [] : [...t.episodes].sort((a, b) => (a.position ?? 1e9) - (b.position ?? 1e9));
  for (const e of sorted) {
    const ex = byLabel.get(e.label.toLowerCase()) ?? null;
    const bad = (code: string, message: string) => { conflict({ code, episode_label: e.label, message }); item.hasConflict = true; };
    let u4 = e.url480, u7 = e.url720;
    const urlErr = [u4, u7].filter(Boolean).find((u) => !HTTP.test(u) || /\s/.test(u) || !MP4.test(u));
    if (urlErr) { bad("INVALID_URL", "URL video harus http(s) dan berkas .mp4"); continue; }
    if (!u4) u4 = u7;
    if (!u7) u7 = u4;
    const hasUrl = !!u4;
    let status = e.status;
    if (status === "ok" && !hasUrl && !(ex && exSrc.get(ex.id)?.size)) {
      plan.warnings.push(`${t.sourceSlug} episode ${e.label}: status ok tanpa URL, disimpan sebagai missing`);
      status = "missing";
    }
    if (status === "waiting_release") {
      if (waiting) { plan.warnings.push(`${t.sourceSlug}: hanya satu episode waiting_release disimpan, "${e.label}" dilewati`); continue; }
      waiting = true;
    }
    const position = e.position ?? ex?.number ?? (/^\d+$/.test(e.label) ? parseInt(e.label, 10) : null);
    if (position == null) { bad("POSITION_REQUIRED", "position wajib untuk label yang bukan angka"); continue; }

    if (!ex) {
      const holder = byNumber.get(position);
      if (holder || usedNumbers.has(position)) { bad("POSITION_CONFLICT", `position ${position} sudah dipakai episode lain`); continue; }
      usedNumbers.add(position);
      item.eps.push({ kind: "create", label: e.label, storeLabel: e.label === String(position) ? null : e.label, number: position, status, freeAt: e.freeAt, releasedAt: e.releasedAt, u4: hasUrl ? u4 : "", u7: hasUrl ? u7 : "" });
      plan.summary.episodes_created++;
      plan.changes.push({ type: "episode_created", source_slug: t.sourceSlug, episode_label: e.label, fields: ["status", ...(hasUrl ? ["url_480", "url_720"] : [])] });
      if (status === "ok") { okNumbers.add(position); if (END_LABEL.test(e.label)) okFinal.push({ label: e.label, number: position }); }
      continue;
    }
    if (e.position != null && e.position !== ex.number) plan.warnings.push(`${t.sourceSlug} episode ${e.label}: position ${e.position} diabaikan, episode sudah memakai ${ex.number}`);
    const set: { status?: EpisodeStatus; freeAt?: Date | null; releasedAt?: Date | null } = {};
    const fields: string[] = [];
    // Status ok tidak pernah diturunkan oleh hasil scrape yang kurang lengkap.
    const next = ex.status === "ok" ? "ok" : status;
    if (next !== ex.status) { set.status = next; fields.push("status"); }
    if (e.freeAt && !sameDate(e.freeAt, ex.freeAt)) { set.freeAt = e.freeAt; fields.push("free_at"); }
    if (e.releasedAt && !sameDate(e.releasedAt, ex.releasedAt)) { set.releasedAt = e.releasedAt; fields.push("released_at"); }
    const urls: { q: "480" | "720"; url: string; src?: Src }[] = [];
    if (hasUrl) for (const [q, u] of [["480", u4], ["720", u7]] as const) {
      const src = exSrc.get(ex.id)?.get(q);
      if (!src || src.url !== u) { urls.push({ q, url: u, src }); fields.push(`url_${q}`); }
    }
    if (!fields.length) { item.eps.push({ kind: "unchanged", label: e.label }); plan.summary.unchanged++; }
    else {
      item.eps.push({ kind: "update", id: ex.id, label: e.label, set, before: { status: ex.status, freeAt: ex.freeAt, releasedAt: ex.releasedAt }, urls, fields });
      plan.summary.episodes_updated++;
      plan.changes.push({ type: "episode_updated", source_slug: t.sourceSlug, title_id: existing!.id, episode_label: e.label, fields });
    }
    if (next === "ok") { okNumbers.add(ex.number); if (END_LABEL.test(ex.label ?? e.label) && !okFinal.some((f) => f.number === ex.number)) okFinal.push({ label: e.label, number: ex.number }); }
  }
  if (!isFilm) item.okAfter = okNumbers.size;

  // 3) Total dan status serial: complete hanya dengan bukti; tidak pernah ditebak dari label saja.
  const total = isFilm ? null : t.totalEpisodes ?? existing?.totalEpisodes ?? null;
  item.total = total;
  if (isFilm) item.state = null;
  else if (t.availableEpisodes != null && t.availableEpisodes < item.okAfter) plan.warnings.push(`${t.sourceSlug}: available_episodes ${t.availableEpisodes} lebih kecil dari episode tayang ${item.okAfter}; dihitung dari episode ok`);
  if (isFilm) { /* film tidak punya status serial */ }
  else if (total != null) item.state = item.okAfter >= total || okFinal.some((f) => f.number === total) ? "complete" : "ongoing";
  else item.state = existing?.seriesState ?? (t.status === "ongoing" ? "ongoing" : null);
  if (!isFilm && t.status === "completed" && item.state !== "complete") plan.warnings.push(`${t.sourceSlug}: status completed diabaikan, bukti tamat belum cukup (${item.okAfter}/${total ?? "?"} episode ok)`);

  // 4) Metadata judul.
  const clear = new Set(t.clearFields);
  const poster = t.posterUrl;
  if (existing) {
    const before = existing;
    const set = (k: string, v: unknown, cur: unknown, label: string) => { if (!sameJson(v, cur)) { item.patch[k] = v; item.patchFields.push(label); } };
    if (t.synopsis) {
      if (before.overviewEditedAt) set("overviewSource", t.synopsis, before.overviewSource, "synopsis");
      else set("overview", t.synopsis, before.overview, "synopsis");
    } else if (clear.has("synopsis")) set("overview", null, before.overview, "synopsis");
    if (t.director) set("director", t.director, before.director, "director"); else if (clear.has("director")) set("director", null, before.director, "director");
    if (t.cast.length) set("cast", t.cast, before.cast, "cast"); else if (clear.has("cast")) set("cast", [], before.cast, "cast");
    if (t.releaseDate) set("releaseDate", t.releaseDate, before.releaseDate, "release_date"); else if (clear.has("release_date")) set("releaseDate", null, before.releaseDate, "release_date");
    if (!isFilm && t.schedule) set("schedule", t.schedule, before.schedule, "schedule"); else if (!isFilm && clear.has("schedule")) set("schedule", null, before.schedule, "schedule");
    if (poster) {
      if (poster !== before.posterSourceUrl) { set("posterSourceUrl", poster, before.posterSourceUrl, "poster_url"); item.patch.posterCheckedAt = null; item.patch.posterError = null; item.poster = "queued"; }
      else item.poster = "unchanged";
    } else if (clear.has("poster_url")) set("posterSourceUrl", null, before.posterSourceUrl, "poster_url");
    const mergedTags = Array.from(new Set([...before.tags, ...tags]));
    if (mergedTags.length !== before.tags.length) set("tags", mergedTags, before.tags, "tags");
    if (!isFilm && t.totalEpisodes != null) set("totalEpisodes", t.totalEpisodes, before.totalEpisodes, "total_episodes");
    if (!isFilm && item.state !== before.seriesState && item.state) set("seriesState", item.state, before.seriesState, "status");
    if (unknown) plan.warnings.push(`${t.sourceSlug}: kategori tidak dikenal, kategori judul tidak diubah`);
    if (item.patchFields.length || item.mapping) {
      plan.summary.titles_updated++;
      plan.changes.push({ type: "title_updated", source_slug: t.sourceSlug, title_id: existing.id, fields: item.patchFields });
    } else if (!item.eps.some((e) => e.kind !== "unchanged")) plan.summary.titles_unchanged++;
    else plan.summary.titles_updated++;
    if (item.mapping) plan.changes.push({ type: "mapping_created", source_slug: t.sourceSlug, title_id: existing.id, note: "cocok persis judul, tahun, kategori" });
    plan.decisions.push({ source_slug: t.sourceSlug, link: item.link, publish: false, quarantine_reason: existing.quarantineReason, gate_reasons: [] });
    return item;
  }

  // 5) Judul baru + quality gate.
  const reasons: string[] = [];
  if (!title) reasons.push("judul kosong");
  if (unknown) reasons.push("kategori tidak dikenal");
  if (category === "18+") reasons.push("kategori 18+ selalu diperiksa manual");
  if (!t.synopsis) reasons.push("sinopsis kosong");
  if (!poster) reasons.push("poster kosong");
  const okEps = item.eps.filter((e) => e.kind === "create" && e.status === "ok" && e.u4);
  if (isFilm) { if (!item.film?.urls.length) reasons.push("film tanpa URL video valid"); }
  else if (!okEps.length) reasons.push("tidak ada episode ok dengan URL valid");
  if (!isFilm && total != null && (total < item.okAfter || total > 1000)) reasons.push(`total episode ${total} tidak masuk akal`);
  if (item.hasConflict) reasons.push("ada konflik data");
  item.gate = reasons;
  item.poster = poster ? "queued" : "none";
  const pass = reasons.length === 0;
  item.publish = pass && mode === "full";
  item.quarantine = item.publish ? null : pass ? `Lolos quality gate, menunggu publikasi manual (mode ${mode})` : `Quarantine: ${reasons.join("; ")}`;
  plan.summary.titles_created++;
  if (item.publish) plan.summary.titles_published++; else plan.summary.titles_quarantined++;
  plan.changes.push({ type: "title_created", source_slug: t.sourceSlug, fields: ["title", "year", "category"], note: item.publish ? "terbit otomatis" : "draft" });
  plan.decisions.push({ source_slug: t.sourceSlug, link: "new", publish: item.publish, status: item.publish ? "published" : "draft", quarantine_reason: item.quarantine, gate_reasons: reasons });
  return item;
}

/* ---------- Penerapan ---------- */

export type Undo =
  | { op: "title_created"; id: number }
  | { op: "title_updated"; id: number; before: Record<string, unknown> }
  | { op: "mapping_created"; id: number }
  | { op: "episode_created"; id: number }
  | { op: "episode_updated"; id: number; before: { status: string; freeAt: string | null; releasedAt: string | null } }
  | { op: "source_created"; id: number }
  | { op: "source_updated"; id: number; before: { originUrl: string; checkStatus: string | null; checkedAt: string | null } };

export type Applied = { titleIds: number[]; undo: Undo[]; errors: Conflict[]; posters: number; created: number; updated: number };

export async function applyPlan(plan: Plan, now = new Date()): Promise<Applied> {
  const out: Applied = { titleIds: [], undo: [], errors: [], posters: 0, created: 0, updated: 0 };
  for (const item of plan.items) {
    if (item.link === "blocked") continue;
    try {
      const undo: Undo[] = [];
      const id = await db.transaction((tx) => applyItem(tx, plan.source, item, undo, now));
      out.undo.push(...undo);
      out.titleIds.push(id);
      if (item.poster === "queued") out.posters++;
      if (item.link === "new") out.created++; else out.updated++;
    } catch (e) {
      out.errors.push({ code: "APPLY_FAILED", source_slug: item.slug, message: e instanceof Error ? e.message.slice(0, 300) : "gagal menyimpan" });
    }
  }
  return out;
}

async function applyItem(tx: Tx, source: string, item: Item, undo: Undo[], now: Date): Promise<number> {
  const t = item.in;
  let titleId: number;
  if (item.link === "new") {
    const slug = await uniqueSlug(tx, { title: item.title, year: t.year, category: item.category });
    const [row] = await tx.insert(titles).values({
      type: item.kind, category: item.category, slug, title: item.title, year: t.year, director: t.director, cast: t.cast,
      overview: t.synopsis, posterSourceUrl: t.posterUrl, releaseDate: t.releaseDate, tags: item.tags,
      country: COUNTRY_BY_CATEGORY[item.category] ?? null, seriesState: item.state, totalEpisodes: item.total, schedule: t.schedule,
      status: item.publish ? "published" : "draft", publishedAt: item.publish ? now : null, quarantineReason: item.quarantine,
    }).returning({ id: titles.id });
    titleId = row.id;
    undo.push({ op: "title_created", id: titleId });
    const [m] = await tx.insert(titleExternalIds).values({ titleId, source, sourceSlug: t.sourceSlug, sourceUrl: t.sourceUrl, linkedBy: "created" }).returning({ id: titleExternalIds.id });
    void m;
  } else {
    const ex = item.existing!;
    titleId = ex.id;
    if (item.mapping) {
      const [m] = await tx.insert(titleExternalIds).values({ titleId, source, sourceSlug: t.sourceSlug, sourceUrl: t.sourceUrl, linkedBy: "auto_exact" }).returning({ id: titleExternalIds.id });
      undo.push({ op: "mapping_created", id: m.id });
    }
    const epChanged = item.eps.some((e) => e.kind !== "unchanged") || !!item.film?.urls.length;
    if (item.patchFields.length || epChanged) {
      const before: Record<string, unknown> = {};
      for (const k of Object.keys(item.patch)) before[k] = (ex as Record<string, unknown>)[k] ?? null;
      before.version = ex.version; before.updatedAt = ex.updatedAt.toISOString();
      await tx.update(titles).set({ ...item.patch, version: sql`${titles.version} + 1`, updatedAt: now }).where(eq(titles.id, titleId));
      undo.push({ op: "title_updated", id: titleId, before });
    }
  }
  for (const u of item.film?.urls ?? []) {
    if (u.src) {
      const [b] = await tx.select().from(mediaSources).where(eq(mediaSources.id, u.src.id));
      await tx.update(mediaSources).set({ originUrl: u.url, checkStatus: null, checkedAt: null }).where(eq(mediaSources.id, u.src.id));
      undo.push({ op: "source_updated", id: u.src.id, before: { originUrl: b.originUrl, checkStatus: b.checkStatus, checkedAt: b.checkedAt?.toISOString() ?? null } });
    } else {
      const [s] = await tx.insert(mediaSources).values({ titleId, quality: u.q, originUrl: u.url }).returning({ id: mediaSources.id });
      undo.push({ op: "source_created", id: s.id });
    }
  }
  for (const e of item.eps) {
    if (e.kind === "unchanged") continue;
    if (e.kind === "create") {
      const [row] = await tx.insert(episodes).values({ titleId, number: e.number, label: e.storeLabel, status: e.status, freeAt: e.freeAt, releasedAt: e.releasedAt }).returning({ id: episodes.id });
      undo.push({ op: "episode_created", id: row.id });
      for (const [q, url] of [["480", e.u4], ["720", e.u7]] as const) {
        if (!url) continue;
        const [s] = await tx.insert(mediaSources).values({ episodeId: row.id, quality: q, originUrl: url }).returning({ id: mediaSources.id });
        undo.push({ op: "source_created", id: s.id });
      }
      continue;
    }
    if (Object.keys(e.set).length) {
      await tx.update(episodes).set(e.set).where(eq(episodes.id, e.id));
      undo.push({ op: "episode_updated", id: e.id, before: { status: e.before.status, freeAt: e.before.freeAt?.toISOString() ?? null, releasedAt: e.before.releasedAt?.toISOString() ?? null } });
    }
    for (const u of e.urls) {
      if (u.src) {
        const [b] = await tx.select().from(mediaSources).where(eq(mediaSources.id, u.src.id));
        await tx.update(mediaSources).set({ originUrl: u.url, checkStatus: null, checkedAt: null }).where(eq(mediaSources.id, u.src.id));
        undo.push({ op: "source_updated", id: u.src.id, before: { originUrl: b.originUrl, checkStatus: b.checkStatus, checkedAt: b.checkedAt?.toISOString() ?? null } });
      } else {
        const [s] = await tx.insert(mediaSources).values({ episodeId: e.id, quality: u.q, originUrl: u.url }).returning({ id: mediaSources.id });
        undo.push({ op: "source_created", id: s.id });
      }
    }
  }
  return titleId;
}

/** Balikkan satu sync run. Ditolak bila ada commit lebih baru yang menyentuh judul yang sama. */
export async function rollbackRun(runId: string): Promise<{ ok: true; reverted: number } | { ok: false; code: "NOT_FOUND" | "CONFLICT"; message: string }> {
  const [run] = await db.select().from(schema.syncRuns).where(eq(schema.syncRuns.id, runId)).limit(1);
  if (!run || run.kind !== "commit") return { ok: false, code: "NOT_FOUND", message: "Sync run tidak ditemukan" };
  if (run.status !== "ok") return { ok: false, code: "CONFLICT", message: `Sync run berstatus ${run.status}, tidak bisa di-rollback` };
  const ops = (run.undo ?? []) as Undo[];
  if (!ops.length) return { ok: false, code: "CONFLICT", message: "Sync run ini tidak mengubah apa pun" };
  const ids = run.titleIds ?? [];
  const later = await db.select({ id: schema.syncRuns.id, t: schema.syncRuns.titleIds }).from(schema.syncRuns)
    .where(and(eq(schema.syncRuns.kind, "commit"), eq(schema.syncRuns.status, "ok"), sql`${schema.syncRuns.createdAt} > (select created_at from sync_runs where id = ${runId})`));
  const clash = later.find((l) => (l.t ?? []).some((x) => ids.includes(x)));
  if (clash) return { ok: false, code: "CONFLICT", message: `Judul yang sama sudah diubah oleh sync run ${clash.id}; rollback run itu lebih dulu` };
  await db.transaction(async (tx) => {
    for (const u of [...ops].reverse()) {
      switch (u.op) {
        case "source_created": await tx.delete(mediaSources).where(eq(mediaSources.id, u.id)); break;
        case "source_updated": await tx.update(mediaSources).set({ originUrl: u.before.originUrl, checkStatus: u.before.checkStatus, checkedAt: u.before.checkedAt ? new Date(u.before.checkedAt) : null }).where(eq(mediaSources.id, u.id)); break;
        case "episode_created": await tx.delete(episodes).where(eq(episodes.id, u.id)); break;
        case "episode_updated": await tx.update(episodes).set({ status: u.before.status as EpisodeStatus, freeAt: u.before.freeAt ? new Date(u.before.freeAt) : null, releasedAt: u.before.releasedAt ? new Date(u.before.releasedAt) : null }).where(eq(episodes.id, u.id)); break;
        case "mapping_created": await tx.delete(titleExternalIds).where(eq(titleExternalIds.id, u.id)); break;
        case "title_created": await tx.delete(titles).where(eq(titles.id, u.id)); break;
        case "title_updated": {
          const b = { ...u.before } as Record<string, unknown>;
          if (typeof b.updatedAt === "string") b.updatedAt = new Date(b.updatedAt);
          await tx.update(titles).set(b).where(eq(titles.id, u.id));
          break;
        }
      }
    }
    await tx.update(schema.syncRuns).set({ status: "rolled_back" }).where(eq(schema.syncRuns.id, runId));
  });
  return { ok: true, reverted: ops.length };
}

export type { EpisodeIn };
