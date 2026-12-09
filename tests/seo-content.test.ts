import test from "node:test";
import assert from "node:assert/strict";
import { clip, looksCut, metaDescription, tidyOverview } from "../src/lib/seo-text";
import { aboutParagraphs, infoRows, joinId, kindLabel, personName, type AboutInput } from "../src/lib/title-about";

const FB = "Nonton Healer (2014) sub indo. Drama Korea lengkap dengan sinopsis, pemeran, dan daftar episode di PojokDrama.";

test("looksCut dan tidyOverview: sinopsis terpotong diberi elipsis", () => {
  assert.equal(looksCut("Drama Korea Healer berkisah tentang seorang kurir malam yang dikenal sebagai"), true);
  assert.equal(looksCut("Kalimat lengkap."), false);
  assert.equal(looksCut("Dia bertanya, “Siapa?”"), false);
  assert.equal(tidyOverview("berkisah tentang kurir malam,"), "berkisah tentang kurir malam…");
  assert.equal(tidyOverview("Lengkap."), "Lengkap.");
  assert.equal(tidyOverview(null), "");
});

test("metaDescription: potongan pendek tidak berakhir di tengah kalimat", () => {
  const d = metaDescription("Drama Korea Healer berkisah tentang seorang kurir malam yang dikenal sebagai", FB);
  assert.ok(d.startsWith("Drama Korea Healer berkisah tentang seorang kurir malam yang dikenal sebagai… Nonton Healer"));
  assert.ok(d.length <= 155);
  assert.ok(/[.…]$/.test(d));
  assert.equal(d, "Drama Korea Healer berkisah tentang seorang kurir malam yang dikenal sebagai… Nonton Healer (2014) sub indo.");
});

test("metaDescription: pakai kalimat utuh terakhir bila sinopsis terpotong", () => {
  const o = "Seorang detektif kehilangan istrinya dalam kasus yang tidak pernah terpecahkan sampai sekarang. Lima tahun kemudian ia bertemu";
  assert.equal(metaDescription(o, FB), "Seorang detektif kehilangan istrinya dalam kasus yang tidak pernah terpecahkan sampai sekarang.");
});

test("metaDescription: sinopsis kosong atau sangat pendek memakai kalimat cadangan", () => {
  assert.equal(metaDescription("", FB), clip(FB));
  assert.ok(metaDescription("Kisah cinta.", FB).startsWith("Kisah cinta. Nonton Healer"));
});

test("clip: tidak memotong di tengah kata dan tidak menyisakan koma", () => {
  const s = clip("satu dua tiga, empat lima enam tujuh delapan sembilan sepuluh", 30);
  assert.ok(s.length <= 30);
  assert.ok(s.endsWith("…"));
  assert.ok(!/,…$/.test(s));
  assert.ok(!/\s…$/.test(s));
});

const base: AboutInput = {
  title: "Healer", year: 2014, type: "series", category: "Drama Korea", country: "Korea Selatan",
  tags: ["Action", "Romance"], director: "Lee Jung-Sub", cast: ["Ji Chang Wook", "Park Min-Young", "Kim Mi-Kyung (1963)", "Yoo Ji-Tae", "Park Won-Sang"],
  releaseDate: "2014-12-08", runtimeMinutes: null, seriesState: "complete", totalEpisodes: 20, released: 20, freeEpisodes: 3, siteName: "PojokDrama",
};

test("aboutParagraphs: kalimat dari data, tanpa keterangan pembeda nama", () => {
  const [p1, p2] = aboutParagraphs(base);
  assert.equal(p1, "Healer adalah drama Korea yang dirilis pada 8 Desember 2014. Serial ini bergenre action dan romance. Disutradarai oleh Lee Jung-Sub, Healer dibintangi Ji Chang Wook, Park Min-Young, Kim Mi-Kyung, dan Yoo Ji-Tae.");
  assert.ok(p2.includes("terdiri dari 20 episode dan sudah tamat"));
  assert.ok(p2.includes("Episode 1 sampai 3 bisa ditonton gratis, episode berikutnya khusus anggota premium."));
});

test("aboutParagraphs: data kosong dilewati, film memakai durasi", () => {
  const [p1, p2] = aboutParagraphs({ ...base, type: "film", category: "Film Korea", tags: [], director: null, cast: [], releaseDate: null, runtimeMinutes: 120, seriesState: null, totalEpisodes: null, released: 0 });
  assert.equal(p1, "Healer adalah film Korea yang dirilis tahun 2014.");
  assert.ok(p2.startsWith("Durasi film sekitar 120 menit."));
});

test("infoRows, kindLabel, joinId, personName", () => {
  const rows = Object.fromEntries(infoRows(base));
  assert.equal(rows.Pemeran, "Ji Chang Wook, Park Min-Young, Kim Mi-Kyung, Yoo Ji-Tae, Park Won-Sang");
  assert.equal(rows.Status, "Tamat");
  assert.equal(kindLabel("Variety Show", "series"), "variety show");
  assert.equal(kindLabel("Lainnya", "film"), "film");
  assert.equal(joinId(["a", "b"]), "a dan b");
  assert.equal(joinId(["a", "b", "c"]), "a, b, dan c");
  assert.equal(personName("Kim Mi-Kyung (1963)"), "Kim Mi-Kyung");
  assert.equal(personName("Lee Min-ho"), "Lee Min-ho");
});

test("genreList: huruf pertama kapital, tahun dan duplikat dibuang", async () => {
  const { genreList } = await import("../src/lib/title-about");
  assert.deepEqual(genreList(["Action", "crime", "2016", "BL", "crime"]), ["Action", "Crime", "BL"]);
});
