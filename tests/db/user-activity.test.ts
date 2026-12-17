/* Tes aktivitas halaman per pengguna terhadap database uji terpisah (npm run test:db). */
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";

const URL_ = process.env.TEST_DATABASE_URL ?? "";
const enabled = /test/i.test(URL_.split("/").pop() ?? "");
if (enabled) process.env.DATABASE_URL = URL_;
const T = enabled ? it : it.skip;

type Mods = { db: typeof import("../../src/db").db; act: typeof import("../../src/lib/user-activity") };
let m: Mods;
let uid = 0, other = 0;

before(async () => {
  if (!enabled) return;
  const [db, act] = await Promise.all([import("../../src/db"), import("../../src/lib/user-activity")]);
  m = { db: db.db, act };
});
after(async () => { await (globalThis as unknown as { __pg?: { end: () => Promise<void> } }).__pg?.end(); });
beforeEach(async () => {
  if (!enabled) return;
  await m.db.execute(sql`truncate users, titles restart identity cascade`);
  await m.db.execute(sql`insert into users (name, email) values ('A', 'a@test.id'), ('B', 'b@test.id')`);
  const r = await m.db.execute<{ id: number }>(sql`select id from users order by id`);
  [uid, other] = [r[0].id, r[1].id];
  await m.db.execute(sql`insert into titles (type, category, slug, title, year, status) values ('series', 'Drama Korea', 'drama-a-2026', 'Drama A', 2026, 'published')`);
});

describe("aktivitas halaman pengguna", () => {
  T("catat tayangan, perbarui lama (hanya naik, dibatasi, hanya pemilik), dan ringkas", async () => {
    const id1 = "view-aaaaaaaaaaaaaaaa", id2 = "view-bbbbbbbbbbbbbbbb";
    await m.act.recordView({ userId: uid, viewId: id1, path: "/series/drama-a-2026", titleId: 1, episode: 3, device: "mobile" });
    await m.act.recordView({ userId: uid, viewId: id1, path: "/ganda", titleId: null, episode: null, device: null });
    await m.act.recordView({ userId: uid, viewId: id2, path: "/harga", titleId: null, episode: null, device: "mobile" });
    await m.act.recordDuration(uid, id1, 120);
    await m.act.recordDuration(uid, id1, 60); // tidak boleh turun
    await m.act.recordDuration(other, id2, 999); // bukan pemilik
    await m.act.recordDuration(uid, id2, 99999); // dibatasi 30 menit
    const rows = await m.db.execute<{ view_id: string; seconds: number }>(sql`select view_id, seconds from user_page_views order by id`);
    assert.deepEqual(rows.map((r) => r.seconds), [120, 1800], "id ganda diabaikan");
    const a = await m.act.activityOf(uid, 30);
    assert.equal(a.totals.views, 2);
    assert.equal(a.totals.seconds, 1920);
    assert.equal(a.pages[0].label, "/harga", "diurutkan menurut lama");
    assert.deepEqual(a.categories, [["Drama Korea", 120]]);
    assert.equal(a.recent.find((r) => r.path.startsWith("/series"))?.label, "Drama A · Eps 3");
    assert.equal((await m.act.activityOf(other, 30)).totals.views, 0);
  });

  T("data dihapus saat akun dihapus", async () => {
    await m.act.recordView({ userId: uid, viewId: "view-cccccccccccccccc", path: "/", titleId: null, episode: null, device: null });
    await m.db.execute(sql`delete from users where id = ${uid}`);
    const [{ n }] = await m.db.execute<{ n: number }>(sql`select count(*)::int n from user_page_views`);
    assert.equal(n, 0);
  });

  T("riwayat tonton: ringkasan, per judul dengan titik lanjut, dan sesi terakhir", async () => {
    await m.db.execute(sql`insert into episodes (title_id, number, label) values (1, 1, null), (1, 2, '2 end')`);
    await m.db.execute(sql`insert into media_sources (episode_id, quality, origin_url) select id, '720', 'http://v.test/a.mp4' from episodes where number = 1`);
    await m.db.execute(sql`insert into play_sessions (user_id, title_id, episode_number, quality, watched_seconds, day, started_at) values
      (${uid}, 1, 1, '720', 300, '2026-12-16', '2026-12-16 10:00+07'), (${uid}, 1, 2, '480', 120, '2026-12-17', '2026-12-17 10:00+07'),
      (${uid}, 1, 2, '480', 0, '2026-12-17', '2026-12-17 11:00+07'), (${other}, 1, 1, '720', 50, '2026-12-17', '2026-12-17 12:00+07')`);
    await m.db.execute(sql`insert into watch_history (user_id, title_id, episode_number, position_seconds) values (${uid}, 1, 2, 95)`);
    const w = await m.act.watchingOf(uid);
    assert.equal(w.totals.sessions, 2, "sesi 0 detik tidak dihitung");
    assert.equal(w.totals.seconds, 420);
    assert.equal(w.titles.length, 1);
    assert.deepEqual([w.titles[0].sessions, w.titles[0].episodes, w.titles[0].resumeEp, w.titles[0].resumePos], [2, 2, 2, 95]);
    assert.deepEqual(w.recent.map((r) => r.episode), ["2 end", "1"], "label episode dipakai bila ada");
    assert.equal((await m.act.watchingOf(other)).totals.sessions, 1);
  });
});
