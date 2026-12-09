import test from "node:test";
import assert from "node:assert/strict";
import { cleanTitle, titleSlug } from "../src/lib/title-clean";
import { planMerges, type MergeRow } from "../src/lib/title-merge";
import { parseImport } from "../src/lib/import";

test("cleanTitle: buang awalan kategori dan tahun yang sama dengan kolom Tahun", () => {
  assert.equal(cleanTitle("Drama Korea Voice (2017)", 2017), "Voice");
  assert.equal(cleanTitle("Drama Korea Healer", 2014), "Healer");
  assert.equal(cleanTitle("Final Table (2026) (2026)", 2026), "Final Table");
  assert.equal(cleanTitle("Nonton Film Korea Asura 2016 Sub Indo", 2016), "Asura");
  assert.equal(cleanTitle("drama china: Love Between Fairy and Devil", 2022), "Love Between Fairy and Devil");
});

test("cleanTitle: judul asli dibiarkan", () => {
  assert.equal(cleanTitle("Reply 1988", 2015), "Reply 1988");
  assert.equal(cleanTitle("Yumi's Cells 3", 2026), "Yumi's Cells 3");
  assert.equal(cleanTitle("Yumi s Cells 3", 2026), "Yumi's Cells 3");
  assert.equal(cleanTitle("Drama Korea Mr Sunshine", 2018), "Mr Sunshine");
  assert.equal(cleanTitle("Running Man", 2010), "Running Man");
  assert.equal(cleanTitle("Running Man 345", 2017), "Running Man Episode 345");
  assert.equal(cleanTitle("Running Man Eps 345", 2017), "Running Man Episode 345");
  assert.equal(cleanTitle("Running Man Episode 320", 2016), "Running Man Episode 320");
  assert.equal(cleanTitle("Running Man Variety Show", 2016), "Running Man Variety Show");
  assert.equal(cleanTitle("Who Are You School 2015", 2015), "Who Are You School 2015");
  assert.equal(cleanTitle("Obsessed 2014", 2014), "Obsessed 2014");
  assert.equal(cleanTitle("Voice (2017)", 2017), "Voice");
  assert.equal(cleanTitle("Drama Korea Voice 2017", 2017), "Voice");
  assert.equal(cleanTitle("Drama Korea", 2020), "Drama Korea");
  assert.equal(cleanTitle("2017", 2017), "2017");
});

test("titleSlug: tahun tidak ditulis dua kali", () => {
  assert.equal(titleSlug("Voice", 2017), "voice-2017");
  assert.equal(titleSlug("Voice (2017)", 2017), "voice-2017");
  assert.equal(titleSlug("Reply 1988", 2015), "reply-1988-2015");
  assert.equal(titleSlug("", 2020), "judul-2020");
});

const row = (o: Partial<MergeRow> & Pick<MergeRow, "id" | "title" | "slug">): MergeRow =>
  ({ type: "series", category: "Drama Korea", year: 2017, status: "published", episodes: 16, ...o });

test("planMerges: duplikat berawalan kategori digabung ke slug bersih", () => {
  const plans = planMerges([
    row({ id: 1, title: "Voice", slug: "voice-2017" }),
    row({ id: 2, title: "Drama Korea Voice (2017)", slug: "drama-korea-voice-2017-2017" }),
    row({ id: 3, title: "Healer", slug: "healer-2014", year: 2014 }),
  ]);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].keeper.id, 1);
  assert.deepEqual(plans[0].dups.map((d) => d.id), [2]);
  assert.equal(plans[0].slug, null);
  assert.equal(plans[0].title, "Voice");
});

test("planMerges: judul tunggal yang kotor dirapikan dan slugnya diganti", () => {
  const plans = planMerges([row({ id: 5, title: "Drama Korea Girl of 0AM", slug: "drama-korea-girl-of-0am-2015", year: 2015 })]);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].title, "Girl of 0AM");
  assert.equal(plans[0].slug, "girl-of-0am-2015");
  assert.equal(plans[0].dups.length, 0);
});

test("planMerges: keeper draf ikut tayang bila duplikatnya tayang; film dan serial tidak digabung", () => {
  const plans = planMerges([
    row({ id: 1, title: "Voice", slug: "voice-2017", status: "draft", episodes: 0 }),
    row({ id: 2, title: "Drama Korea Voice", slug: "drama-korea-voice-2017-2017" }),
    row({ id: 3, title: "Voice", slug: "voice-2017-film-korea", type: "film", category: "Film Korea" }),
  ]);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].keeper.id, 1);
  assert.equal(plans[0].publish, true);
});

test("planMerges: tahun di akhir judul tidak memisahkan judul yang sama", () => {
  const plans = planMerges([
    row({ id: 143, type: "film", category: "Film Korea", year: 2014, title: "Obsessed 2014", slug: "obsessed-2014-2014", episodes: 0 }),
    row({ id: 318, type: "film", category: "Film Korea", year: 2014, title: "Film Korea Obsessed 2014", slug: "film-korea-obsessed-2014-2014", episodes: 0 }),
  ]);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].keeper.id, 143);
  assert.equal(plans[0].title, "Obsessed 2014");
  assert.equal(plans[0].slug, "obsessed-2014");
  assert.deepEqual(plans[0].dups.map((d) => d.id), [318]);
});

test("planMerges: slug tujuan yang sudah dipakai judul lain tidak direbut", () => {
  const plans = planMerges([
    row({ id: 1, title: "Drama Korea Voice", slug: "drama-korea-voice-2017-2017" }),
    row({ id: 9, title: "Voice", slug: "voice-2017", type: "film", category: "Film Korea" }),
  ]);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].slug, null);
  assert.ok(plans[0].notes.some((n) => n.includes("sudah dipakai")));
});

test("impor: judul berawalan kategori menjadi judul yang sama dengan baris bersih", () => {
  const H = "judul,tahun,kategori,episode,url_video_480,url_video_720";
  const u = (n: string) => `http://v.test/${n}.mp4`;
  const r = parseImport(`${H}\nVoice,2017,Drama Korea,1,${u("a")},${u("b")}\nDrama Korea Voice (2017),2017,Drama Korea,2,${u("c")},${u("d")}`, "csv");
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.equal(r.titles.length, 1);
  assert.equal(r.titles[0].title, "Voice");
  assert.equal(r.titles[0].episodes.length, 2);
});

test("impor: judul yang dirapikan diberi peringatan", () => {
  const H = "judul,tahun,kategori,episode,url_video_480,url_video_720";
  const r = parseImport(`${H}\nDrama Korea Healer,2014,Drama Korea,1,http://v.test/a.mp4,http://v.test/b.mp4`, "csv");
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.equal(r.titles[0].title, "Healer");
  assert.ok(r.titles[0].warnings.some((w) => w.includes("Judul dirapikan")));
});
