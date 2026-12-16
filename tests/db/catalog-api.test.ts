/* Tes API katalog terhadap database uji TERPISAH. Jalankan: npm run test:db
   Butuh TEST_DATABASE_URL (nama database harus mengandung "test"); tanpa itu semua tes dilewati.
   Tidak pernah menyentuh database produksi atau pengembangan. */
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";

const URL_ = process.env.TEST_DATABASE_URL ?? "";
const enabled = /test/i.test(URL_.split("/").pop() ?? "");
if (enabled) process.env.DATABASE_URL = URL_;
const T = enabled ? it : it.skip;

type Mods = {
  db: typeof import("../../src/db").db; schema: typeof import("../../src/db").schema;
  service: typeof import("../../src/lib/catalog-api/service"); config: typeof import("../../src/lib/catalog-api/config");
  tokens: typeof import("../../src/lib/catalog-api/tokens"); sync: typeof import("../../src/lib/catalog-api/sync");
  imp: typeof import("../../src/lib/import"); commit: typeof import("../../src/lib/import-commit");
  preview: typeof import("../../src/app/api/v1/catalog/sync/preview/route"); commitRoute: typeof import("../../src/app/api/v1/catalog/sync/commit/route");
  health: typeof import("../../src/app/api/v1/health/route");
};
let m: Mods;
const actor = { tokenId: null, ip: "127.0.0.1" };
const u = (n: string) => `http://v.test/${n}.mp4`;
let k = 0;
const key = () => `test-key-${Date.now()}-${++k}`;

const ep = (label: string, o: Record<string, unknown> = {}) => ({ label, position: /^\d+$/.test(label) ? +label : undefined, url_480: u(`${label.replace(/\W+/g, "_")}-480`), url_720: u(`${label.replace(/\W+/g, "_")}-720`), status: "ok", ...o });
const title = (o: Record<string, unknown> = {}) => ({
  source_slug: "crash-s2-2026", source_url: "https://drakorid.test/nonton/crash-s2-2026/", title: "Crash S2", year: 2026,
  synopsis: "Sinopsis lengkap.", categories: ["Drama Korea", "Action"], poster_url: "https://img.test/p.jpg", total_episodes: 12, status: "ongoing",
  schedule: { timezone: "Asia/Jakarta", days: ["monday", "tuesday"], time: "23:30", next_episode_at: "2026-12-16T23:30:00+07:00" },
  episodes: [ep("1"), ep("2")], ...o,
});
const body = (...t: Record<string, unknown>[]) => ({ source: "drakorid", mode: "upsert", titles: t.length ? t : [title()] });
const counts = async () => {
  const c = async (t: string) => (await m.db.execute(sql`select count(*)::int n from ${sql.raw(t)}`))[0].n as number;
  return { titles: await c("titles"), episodes: await c("episodes"), media: await c("media_sources"), ext: await c("title_external_ids") };
};
const commit = (b: unknown, mode?: string, k2 = key()) => m.service.commitSync({ payload: b }, k2, actor).then((r) => { void mode; return r; });

before(async () => {
  if (!enabled) return;
  const [db, service, config, tokens, sync, imp, commit_, preview, commitRoute, health] = await Promise.all([
    import("../../src/db"), import("../../src/lib/catalog-api/service"), import("../../src/lib/catalog-api/config"),
    import("../../src/lib/catalog-api/tokens"), import("../../src/lib/catalog-api/sync"), import("../../src/lib/import"),
    import("../../src/lib/import-commit"), import("../../src/app/api/v1/catalog/sync/preview/route"),
    import("../../src/app/api/v1/catalog/sync/commit/route"), import("../../src/app/api/v1/health/route"),
  ]);
  m = { db: db.db, schema: db.schema as Mods["schema"], service, config, tokens, sync, imp, commit: commit_, preview, commitRoute, health };
});

after(async () => {
  // Tutup koneksi bersama agar proses uji berhenti.
  const g = globalThis as unknown as { __pg?: { end: () => Promise<void> } };
  await g.__pg?.end();
});

beforeEach(async () => {
  if (!enabled) return;
  await m.db.execute(sql`truncate titles, sync_runs, api_tokens restart identity cascade`);
  await m.db.execute(sql`delete from settings where key = 'catalog_api.mode'`);
  await m.config.setMode("mapped");
});

describe("API katalog", () => {
  T("health tanpa token", async () => {
    const r = await m.health.GET();
    assert.deepEqual(await r.json(), { ok: true, service: "pojok-drama-catalog-api", version: "1.0.0" });
  });

  T("autentikasi dan scope", async () => {
    const mk = (auth?: string, idem = key()) => new Request("http://x/api/v1/catalog/sync/preview", { method: "POST", headers: { ...(auth ? { authorization: auth } : {}), "idempotency-key": idem }, body: JSON.stringify(body()) });
    assert.equal((await m.preview.POST(mk())).status, 401);
    assert.equal((await m.preview.POST(mk("Bearer pdk_salahsalahsalahsalahsalah"))).status, 401);
    const { token: onlyRead } = await m.tokens.createToken({ name: "r", scopes: ["catalog:read"], expiresAt: null, adminId: null });
    assert.equal((await m.preview.POST(mk(`Bearer ${onlyRead}`))).status, 403);
    const { id, token } = await m.tokens.createToken({ name: "p", scopes: ["catalog:preview"], expiresAt: null, adminId: null });
    assert.equal((await m.preview.POST(mk(`Bearer ${token}`))).status, 200);
    // commit butuh catalog:write
    const c = new Request("http://x/api/v1/catalog/sync/commit", { method: "POST", headers: { authorization: `Bearer ${token}`, "idempotency-key": key() }, body: JSON.stringify(body()) });
    assert.equal((await m.commitRoute.POST(c)).status, 403);
    await m.tokens.revokeToken(id);
    assert.equal((await m.preview.POST(mk(`Bearer ${token}`))).status, 401);
    const { token: old } = await m.tokens.createToken({ name: "old", scopes: ["catalog:preview"], expiresAt: new Date(Date.now() - 1000), adminId: null });
    assert.equal((await m.preview.POST(mk(`Bearer ${old}`))).status, 401);
    // token tersimpan sebagai hash, bukan teks asli
    const rows = await m.db.select().from(m.schema.apiTokens);
    assert.ok(rows.every((r) => !r.tokenHash.startsWith("pdk_") && r.tokenHash.length === 64));
  });

  T("payload tidak valid ditolak dengan detail jalur", async () => {
    await assert.rejects(() => m.service.previewSync(body(title({ episodes: [{ position: 1 }] })), actor), (e: { code: string; details: { path: string }[] }) => e.code === "VALIDATION_ERROR" && e.details[0].path === "titles[0].episodes[0].label");
  });

  T("preview tidak mengubah katalog", async () => {
    const before = await counts();
    const r = await m.service.previewSync(body(), actor);
    assert.equal(r.summary && (r.summary as { titles_created: number }).titles_created, 1);
    assert.deepEqual(await counts(), before);
  });

  T("commit membuat judul draft dengan episode, jadwal, dan label nonstandar", async () => {
    const eps = [ep("1-1", { position: 1 }), ep("1 full", { position: 2 }), ep("12 End", { position: 12 })];
    const r = await commit(body(title({ episodes: eps, total_episodes: 12 })));
    assert.equal(r.body.status, "ok");
    const [t] = await m.db.select().from(m.schema.titles);
    assert.equal(t.status, "draft");
    assert.match(t.quarantineReason ?? "", /menunggu publikasi/);
    assert.deepEqual(t.schedule, { timezone: "Asia/Jakarta", days: ["monday", "tuesday"], time: "23:30", next_episode_at: "2026-12-16T23:30:00+07:00" });
    assert.equal(t.seriesState, "complete"); // episode final 12 End pada posisi = total
    const e = await m.db.select().from(m.schema.episodes).orderBy(m.schema.episodes.number);
    assert.deepEqual(e.map((x) => [x.number, x.label]), [[1, "1-1"], [2, "1 full"], [12, "12 End"]]);
    assert.equal((await counts()).media, 6);
  });

  T("commit ulang tanpa duplikat dan idempotency-key", async () => {
    const b = body();
    const k1 = key();
    await m.service.commitSync({ payload: b }, k1, actor);
    const c1 = await counts();
    const again = await m.service.commitSync({ payload: b }, key(), actor); // key baru, payload sama
    assert.deepEqual(await counts(), c1);
    assert.equal((again.body.summary as { titles_created: number; episodes_created: number }).titles_created, 0);
    assert.equal((again.body.summary as { episodes_created: number }).episodes_created, 0);
    const replay = await m.service.commitSync({ payload: b }, k1, actor); // key sama
    assert.equal(replay.body.idempotent_replay, true);
    assert.equal(replay.wrote, false);
    assert.deepEqual(await counts(), c1);
    await assert.rejects(() => m.service.commitSync({ payload: body(title({ title: "Lain" })) }, k1, actor), (e: { code: string }) => e.code === "IDEMPOTENCY_CONFLICT");
    await assert.rejects(() => m.service.commitSync({ payload: b }, "pendek", actor), (e: { code: string }) => e.code === "VALIDATION_ERROR");
  });

  T("commit dari preview_id", async () => {
    const pv = await m.service.previewSync(body(), actor);
    const r = await m.service.commitSync({ previewId: pv.preview_id! }, key(), actor);
    assert.equal(r.body.status, "ok");
    assert.equal((await counts()).titles, 1);
    await assert.rejects(() => m.service.commitSync({ previewId: "prev_tidakada" }, key(), actor), (e: { code: string }) => e.code === "NOT_FOUND");
  });

  T("URL kosong dan status non-ok tidak menimpa data lama", async () => {
    await commit(body());
    const before = (await m.db.select().from(m.schema.mediaSources)).map((x) => x.originUrl).sort();
    await commit(body(title({ synopsis: "", poster_url: null, schedule: null, episodes: [ep("1", { url_480: "", url_720: "", status: "missing" }), ep("2", { url_480: null, url_720: null, status: "waiting_release" })] })));
    assert.deepEqual((await m.db.select().from(m.schema.mediaSources)).map((x) => x.originUrl).sort(), before);
    const [t] = await m.db.select().from(m.schema.titles);
    assert.equal(t.overview, "Sinopsis lengkap.");
    assert.ok(t.schedule, "jadwal lama tetap");
    assert.ok((await m.db.select().from(m.schema.episodes)).every((x) => x.status === "ok"), "status ok tidak diturunkan");
    // URL baru yang berbeda menjadi update
    await commit(body(title({ episodes: [ep("1", { url_480: u("baru"), url_720: u("baru") })] })));
    assert.ok((await m.db.select().from(m.schema.mediaSources)).some((x) => x.originUrl === u("baru")));
  });

  T("clear_fields eksplisit boleh mengosongkan", async () => {
    await commit(body());
    await commit(body(title({ schedule: null, clear_fields: ["schedule"], episodes: [] })));
    const [t] = await m.db.select().from(m.schema.titles);
    assert.equal(t.schedule, null);
  });

  T("episode non-ok disimpan internal dan tidak dihitung tayang; waiting_release hanya satu", async () => {
    await commit(body(title({ episodes: [ep("1"), ep("2", { url_480: "", url_720: "", status: "premium", free_at: "2026-12-20T00:00:00+07:00" }), ep("3", { url_480: "", url_720: "", status: "waiting_release" }), ep("4", { url_480: "", url_720: "", status: "waiting_release" })] })));
    const rows = await m.db.select().from(m.schema.episodes).orderBy(m.schema.episodes.number);
    assert.deepEqual(rows.map((x) => [x.number, x.status]), [[1, "ok"], [2, "premium"], [3, "waiting_release"]]);
    assert.ok(rows[1].freeAt);
    const { releasedCount } = (await m.db.execute(sql`select count(*)::int as "releasedCount" from episodes where status = 'ok'`))[0] as { releasedCount: number };
    assert.equal(releasedCount, 1);
  });

  T("status complete hanya dengan bukti; completed tanpa bukti diabaikan", async () => {
    await commit(body(title({ status: "completed", total_episodes: 12, episodes: [ep("1"), ep("12 End", { position: 12 })] })));
    let [t] = await m.db.select().from(m.schema.titles);
    assert.equal(t.seriesState, "complete"); // episode final berlabel End pada posisi = total
    await m.db.execute(sql`truncate titles restart identity cascade`);
    await commit(body(title({ status: "completed", total_episodes: 12, episodes: [ep("1"), ep("12 End", { position: 11 })] })));
    [t] = await m.db.select().from(m.schema.titles);
    assert.equal(t.seriesState, "ongoing"); // posisi tidak konsisten dengan total
    await m.db.execute(sql`truncate titles restart identity cascade`);
    await commit(body(title({ total_episodes: null, status: "unknown", episodes: [ep("1"), ep("2 End", { position: 2 })] })));
    [t] = await m.db.select().from(m.schema.titles);
    assert.equal(t.seriesState, null); // total tidak diketahui: tidak disimpulkan dari label
    await commit(body(title({ total_episodes: 2, episodes: [] })));
    [t] = await m.db.select().from(m.schema.titles);
    assert.equal(t.seriesState, "complete"); // jumlah ok mencapai total
  });

  T("possible duplicate menjadi konflik, bukan judul baru; kecocokan persis otomatis ditautkan", async () => {
    await m.db.insert(m.schema.titles).values({ type: "series", category: "Drama Korea", slug: "crash-s2-2026", title: "Crash S2", year: 2026, status: "published", totalEpisodes: 12, seriesState: "ongoing" });
    const r = await commit(body(title({ source_slug: "crash-2-2026", title: "Crash S2 Fury Road", categories: ["Drama Korea"] })));
    assert.equal((r.body.conflicts as { code: string }[])[0].code, "possible_duplicate");
    assert.equal((await counts()).titles, 1);
    assert.equal((await counts()).ext, 0);
    const exact = await commit(body(title()));
    assert.equal((await counts()).titles, 1, "tidak membuat judul dobel");
    assert.equal((await counts()).ext, 1, "pemetaan dibuat otomatis");
    assert.equal(exact.body.status, "ok");
    // sumber yang sama dengan slug lain untuk judul yang sudah dipetakan: konflik
    const r2 = await commit(body(title({ source_slug: "slug-lain" })));
    assert.equal((r2.body.conflicts as { code: string }[])[0].code, "SOURCE_MISMATCH");
  });

  T("mode shadow mencatat keputusan tanpa menulis katalog; mode off menolak", async () => {
    await m.config.setMode("shadow");
    const before = await counts();
    const r = await commit(body());
    assert.equal(r.body.status, "shadow");
    assert.equal(r.body.applied, false);
    assert.deepEqual(await counts(), before);
    await m.config.setMode("off");
    await assert.rejects(() => commit(body()), (e: { code: string }) => e.code === "FORBIDDEN");
    await assert.rejects(() => m.service.previewSync(body(), actor), (e: { code: string }) => e.code === "FORBIDDEN");
  });

  T("mode full: lolos gate terbit otomatis, tidak lolos masuk karantina", async () => {
    await m.config.setMode("full");
    await commit(body(title(), title({ source_slug: "tanpa-sinopsis", title: "Tanpa Sinopsis", synopsis: null }), title({ source_slug: "dewasa", title: "Dewasa", categories: ["18+"] })));
    const rows = await m.db.select().from(m.schema.titles).orderBy(m.schema.titles.id);
    const by = Object.fromEntries(rows.map((r) => [r.title, r]));
    assert.equal(by["Crash S2"].status, "published");
    assert.equal(by["Crash S2"].quarantineReason, null);
    assert.equal(by["Tanpa Sinopsis"].status, "draft");
    assert.match(by["Tanpa Sinopsis"].quarantineReason!, /sinopsis kosong/);
    assert.equal(by["Dewasa"].status, "draft");
  });

  T("rollback mengembalikan judul baru dan perubahan; ditolak bila ada commit lebih baru", async () => {
    const r1 = await commit(body());
    const id1 = r1.body.sync_run_id!;
    const r2 = await commit(body(title({ synopsis: "Sinopsis baru.", episodes: [ep("1"), ep("2"), ep("3")] })));
    const id2 = r2.body.sync_run_id!;
    const bad = await m.sync.rollbackRun(id1);
    assert.equal(bad.ok, false);
    const ok2 = await m.sync.rollbackRun(id2);
    assert.equal(ok2.ok, true);
    const [t] = await m.db.select().from(m.schema.titles);
    assert.equal(t.overview, "Sinopsis lengkap.");
    assert.equal((await counts()).episodes, 2);
    const ok1 = await m.sync.rollbackRun(id1);
    assert.equal(ok1.ok, true);
    assert.deepEqual(await counts(), { titles: 0, episodes: 0, media: 0, ext: 0 });
    const [run] = await m.db.select().from(m.schema.syncRuns).where(sql`id = ${id1}`);
    assert.equal(run.status, "rolled_back");
  });

  const film = (o: Record<string, unknown> = {}) => ({
    source_slug: "film-x-2025", title: "Film X", year: 2025, type: "film", synopsis: "Sinopsis film.", categories: ["Film Korea", "Romance"],
    poster_url: "https://img.test/f.jpg", url_480: u("fx-480"), url_720: u("fx-720"), ...o,
  });

  T("film: dibuat sebagai draft di mode mapped, terbit otomatis di mode full, update URL, tanpa episode", async () => {
    const r = await commit(body(film()));
    assert.equal(((r.body as unknown) as { summary: Record<string, number> }).summary.titles_created, 1);
    let [t] = await m.db.select().from(m.schema.titles);
    assert.equal(t.type, "film"); assert.equal(t.category, "Film Korea"); assert.equal(t.status, "draft");
    assert.equal(t.totalEpisodes, null); assert.equal(t.seriesState, null);
    const c = await counts();
    assert.equal(c.episodes, 0); assert.equal(c.media, 2);
    // Kirim ulang tanpa perubahan: tidak ada yang berubah.
    const again = await commit(body(film()));
    assert.equal(((again.body as unknown) as { summary: Record<string, number> }).summary.titles_unchanged, 1);
    // URL baru memperbarui sumber yang sama.
    const up = await commit(body(film({ url_480: u("fx-480b") })));
    assert.equal(((up.body as unknown) as { summary: Record<string, number> }).summary.titles_updated, 1);
    assert.equal((await counts()).media, 2);
    // Mode full: film baru yang lolos gate terbit.
    await m.config.setMode("full");
    await commit(body(film({ source_slug: "film-y-2024", title: "Film Y", year: 2024 })));
    [t] = await m.db.select().from(m.schema.titles).where(sql`title = 'Film Y'`);
    assert.equal(t.status, "published");
  });

  T("film: satu episode dipakai sebagai sumber; banyak episode ditolak; tanpa URL masuk quarantine", async () => {
    await m.config.setMode("full");
    await commit(body(film({ url_480: undefined, url_720: undefined, episodes: [ep("full")] })));
    assert.equal((await counts()).media, 2);
    const many = await commit(body(film({ source_slug: "f2", title: "Film Dua", episodes: [ep("1"), ep("2")] })));
    assert.equal((many.body.conflicts as { code: string }[])[0].code, "VALIDATION_ERROR");
    await commit(body(film({ source_slug: "f3", title: "Film Tiga", url_480: undefined, url_720: undefined })));
    const [t] = await m.db.select().from(m.schema.titles).where(sql`title = 'Film Tiga'`);
    assert.equal(t.status, "draft"); assert.match(t.quarantineReason ?? "", /film tanpa URL/);
  });

  T("film: kategori dari kata umum + negara, serial berkategori Film dan tipe tertukar ditolak", async () => {
    await commit(body(film({ source_slug: "m1", title: "Movie Satu", categories: ["Movie", "Drama"], country: "Japan" })));
    const [t] = await m.db.select().from(m.schema.titles).where(sql`title = 'Movie Satu'`);
    assert.equal(t.category, "Film Jepang");
    const bad = await commit(body(title({ source_slug: "s-film", title: "Serial Salah", categories: ["Film Korea"], type: "series" })));
    assert.equal((bad.body.conflicts as { code: string }[])[0].code, "TYPE_CATEGORY_MISMATCH");
    // Slug yang sama kini dikirim sebagai serial: tipe tidak cocok dengan judul film yang sudah dipetakan.
    const mism = await commit(body(title({ source_slug: "m1", title: "Movie Satu", categories: ["Drama Jepang"] })));
    assert.equal((mism.body.conflicts as { code: string }[])[0].code, "TYPE_MISMATCH");
  });

  T("variety show dan running man: alias kategori dan label non-angka", async () => {
    await commit(body(title({
      source_slug: "vs-1", title: "Variety Hebat", year: 2024, categories: ["Variety", "Reality Show"], total_episodes: null, schedule: null,
      episodes: [ep("E10 2024-05-04", { position: 10 }), ep("E11 2024-05-11", { position: 11 })],
    }), title({ source_slug: "rm-1", title: "Running Man Spesial", year: 2024, categories: ["Running Man", "Variety"], total_episodes: null, schedule: null })));
    const rows = await m.db.select().from(m.schema.titles).orderBy(m.schema.titles.id);
    assert.deepEqual(rows.map((r) => r.category), ["Variety Show", "Running Man"]);
    assert.equal(rows[0].type, "series");
    assert.equal(rows[0].seriesState, "ongoing", "tanpa total, tidak pernah ditebak tamat");
    assert.equal((await counts()).episodes, 4);
  });

  T("semua 12 kategori resmi bisa disinkronkan (serial dan film), 18+ selalu draft, kategori asing ke Lainnya", async () => {
    await m.config.setMode("full");
    const cats = ["Drama Korea", "Drama China", "Drama Jepang", "Drama Thailand", "Film Korea", "Film China", "Film Jepang", "Film Thailand", "Variety Show", "Running Man", "18+", "Lainnya"];
    const items = cats.map((c, i) => c.startsWith("Film ")
      ? film({ source_slug: `c${i}`, title: `Judul ${i}`, categories: [c] })
      : title({ source_slug: `c${i}`, title: `Judul ${i}`, categories: [c], total_episodes: null, schedule: null }));
    const r = await commit(body(...items));
    assert.equal((r.body.conflicts as unknown[]).length, 0);
    const rows = await m.db.select().from(m.schema.titles).orderBy(m.schema.titles.id);
    assert.deepEqual(rows.map((x) => x.category), cats);
    assert.deepEqual(rows.map((x) => x.status), cats.map((c) => (c === "18+" ? "draft" : "published")));
    assert.deepEqual(rows.map((x) => x.type), cats.map((c) => (c.startsWith("Film ") ? "film" : "series")));
    // Kategori asing: masuk Lainnya sebagai draft, nama aslinya tetap jadi tag.
    await commit(body(title({ source_slug: "anime-1", title: "Anime Satu", categories: ["Anime", "Action"], total_episodes: null, schedule: null })));
    const [a] = await m.db.select().from(m.schema.titles).where(sql`title = 'Anime Satu'`);
    assert.equal(a.category, "Lainnya"); assert.equal(a.status, "draft"); assert.ok(a.tags.includes("Anime"));
  });

  T("URL bukan mp4 menjadi konflik", async () => {
    const r2 = await commit(body(title({ episodes: [ep("1"), ep("2", { url_480: "http://v.test/a.m3u8", url_720: "" })] })));
    assert.ok((r2.body.conflicts as { code: string }[]).some((c) => c.code === "INVALID_URL"));
    assert.equal((await counts()).episodes, 1, "episode lain tetap masuk");
  });

  T("regresi impor CSV: judul, episode berlabel, dan impor ulang tanpa duplikat", async () => {
    const csv = ["judul,tahun,kategori,episode,url_video_480,url_video_720",
      `Variety A,2022,Variety Show,1-1,${u("a")},${u("a2")}`, `Variety A,2022,Variety Show,1 full,${u("b")},${u("b2")}`, `Variety A,2022,Variety Show,3 end,${u("c")},${u("c2")}`].join("\n");
    const r = m.imp.parseImport(csv, "csv");
    assert.ok(!("error" in r));
    if ("error" in r) return;
    const s = await m.commit.commitImport(r.titles, "draft");
    assert.equal(s.created, 1);
    assert.equal((await counts()).episodes, 3);
    const s2 = await m.commit.commitImport(r.titles, "draft");
    assert.equal(s2.created, 0);
    assert.equal((await counts()).episodes, 3);
    const eps = await m.db.select().from(m.schema.episodes);
    assert.ok(eps.every((e) => e.status === "ok"));
  });
});
