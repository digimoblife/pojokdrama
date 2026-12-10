import test from "node:test";
import assert from "node:assert/strict";
import { GENRES, breakdownText, genreBySlug, genreCopy, genresOfTags, hubLinks, hubYears, countryHub, countryHubCopy, countryHubMatches, pagedHref, stateCopy, yearCopy } from "../src/lib/hubs";

test("genresOfTags: tanpa beda huruf, satu tag bisa masuk satu genre", () => {
  assert.deepEqual(genresOfTags(["mystery"]).map((g) => g.slug), ["misteri"]);
  assert.deepEqual(genresOfTags(["Mystery", "Romance", "2023"]).map((g) => g.slug), ["romantis", "misteri"]);
  assert.deepEqual(genresOfTags(["school", "Youth"]).map((g) => g.slug), ["remaja"]);
  assert.deepEqual(genresOfTags(["Runtime: Wed. & Thu. 21:00"]), []);
});

test("slug genre unik dan genreBySlug", () => {
  assert.equal(new Set(GENRES.map((g) => g.slug)).size, GENRES.length);
  assert.equal(genreBySlug("romantis")?.name, "Romantis");
  assert.equal(genreBySlug("tidak-ada"), undefined);
});

test("breakdownText", () => {
  assert.equal(breakdownText([{ category: "Drama Korea", n: 120 }]), "120 drama Korea");
  assert.equal(breakdownText([{ category: "Drama China", n: 40 }, { category: "Drama Korea", n: 120 }]), "120 drama Korea dan 40 drama China");
  assert.equal(breakdownText([{ category: "Film Thailand", n: 12 }, { category: "Drama China", n: 40 }, { category: "Drama Korea", n: 120 }, { category: "Lainnya", n: 0 }]),
    "120 drama Korea, 40 drama China, dan 12 film Thailand");
});

test("breakdownText: kategori kecil digabung", () => {
  const b = [1, 2, 3, 4, 5, 6].map((n, i) => ({ category: ["Drama Korea", "Drama China", "Film Korea", "Film China", "Variety Show", "Lainnya"][i], n }));
  assert.equal(breakdownText(b), "6 judul lain, 5 variety show, 4 film China, 3 film Korea, dan 3 judul lainnya");
});

test("copy hub memuat keyword sasaran", () => {
  const c = genreCopy(genreBySlug("romantis")!, 160, [{ category: "Drama Korea", n: 120 }, { category: "Drama China", n: 40 }]);
  // Romantis punya hub /drama-korea/romantis, jadi hub lintas negara tidak memakai "drama korea romantis" di title.
  assert.equal(c.title, "Drama Romantis Sub Indo: Korea, China, dan Film");
  assert.equal(genreCopy(genreBySlug("komedi")!, 10, []).title, "Drama Korea Komedi dan Drama China Komedi Sub Indo");
  assert.ok(c.intro.includes("Ada 160 judul romantis sub indo: 120 drama Korea dan 40 drama China."));
  assert.equal(genreCopy(genreBySlug("wuxia")!, 11, []).title, "Nonton Drama China Wuxia Sub Indo");
  assert.equal(yearCopy(2026, 85, []).title, "Drakor 2026 dan Drama 2026 Sub Indo");
  assert.ok(stateCopy("complete", 10, [{ category: "Drama Korea", n: 10 }]).title.includes("Drama Tamat Sub Indo"));
  assert.ok(stateCopy("ongoing", 0, []).intro.startsWith("Belum ada drama ongoing"));
});

test("hubYears, pagedHref, hubLinks", () => {
  const ys = hubYears(new Date("2026-12-09"));
  assert.equal(ys[0], 2027);
  assert.equal(ys[ys.length - 1], 1990);
  assert.equal(pagedHref("/tamat", 1), "/tamat");
  assert.equal(pagedHref("/tamat", 3), "/tamat?page=3");
  const l = hubLinks({ genres: { romantis: 300, wuxia: 2 }, years: { 2026: 85, 2013: 3 }, ongoing: 0, complete: 404 }, "/genre/romantis");
  assert.deepEqual(l[0].links.map((x) => x.href), ["/tamat"]);
  assert.deepEqual(l[1].links, []);
  assert.deepEqual(l[2].links.map((x) => x.href), ["/tahun/2026"]);
});

test("hub per negara: hanya hub terdaftar, title memuat keyword", () => {
  assert.equal(countryHub("drama-korea", "romantis")?.name, "Romantis");
  assert.equal(countryHub("drama-korea", "komedi"), undefined);
  assert.equal(countryHub("drama-korea", "kolosal"), undefined);
  const c = countryHubCopy(countryHub("drama-korea", "romantis")!, 120);
  assert.equal(c.title, "Drama Korea Romantis Terbaru Sub Indo");
  assert.equal(c.h1, "Drama Korea Romantis Sub Indo");
  assert.ok(c.description.startsWith("Nonton drama Korea romantis terbaru sub indo di PojokDrama: 120 drakor romantis"));
  assert.ok(c.intro.includes("Ada 120 drakor romantis sub indo"));
  assert.ok(c.intro.endsWith("halaman Drama dan Film Romantis."));

  const k = countryHub("drama-china", "kolosal")!;
  assert.ok(k.tags.includes("Historical") && k.tags.includes("Wuxia"));
  const d = countryHubCopy(k, 80);
  assert.equal(d.title, "Drama China Kolosal Terbaru Sub Indo");
  assert.equal(d.h1, "Drama China Kolosal Sub Indo");
  assert.ok(d.description.startsWith("Nonton drama China kolosal terbaru sub indo di PojokDrama: 80 drachin kolosal"));
  assert.ok(d.intro.endsWith("halaman Drama dan Film Sejarah."));
  for (const x of [c, d]) assert.ok(x.description.length <= 160, x.description);

  const l = hubLinks({ genres: {}, years: {}, ongoing: 0, complete: 0, countryHubs: { "drama-korea/romantis": 50, "drama-china/kolosal": 2 } });
  assert.deepEqual(l[3].links, [{ href: "/drama-korea/romantis", label: "Drama Korea Romantis" }]);
  assert.deepEqual(hubLinks({ genres: {}, years: {}, ongoing: 0, complete: 0, countryHubs: { "drama-china/kolosal": 9 } }, "/drama-china/kolosal")[3].links, []);
});

test("hub komedi romantis: butuh tag romantis dan komedi", () => {
  const h = countryHub("drama-korea", "komedi-romantis")!;
  assert.ok(countryHubMatches(h, "Drama Korea", ["Romance", "comedy"]));
  assert.ok(countryHubMatches(h, "Drama Korea", ["Romantic Comedy"]));
  assert.ok(!countryHubMatches(h, "Drama Korea", ["Romance", "Melodrama"]));
  assert.ok(!countryHubMatches(h, "Drama Korea", ["Comedy"]));
  assert.ok(!countryHubMatches(h, "Drama China", ["Romance", "Comedy"]));
  // Hub satu syarat tetap cukup dengan satu tag.
  assert.ok(countryHubMatches(countryHub("drama-korea", "romantis")!, "Drama Korea", ["romance"]));
  const c = countryHubCopy(h, 140);
  assert.equal(c.title, "Drama Korea Komedi Romantis Terbaru Sub Indo");
  assert.equal(c.h1, "Drama Korea Komedi Romantis Sub Indo");
  assert.ok(c.description.startsWith("Nonton drama Korea komedi romantis terbaru sub indo"));
  assert.ok(c.description.length <= 160, c.description);
  assert.ok(c.intro.includes("comedy romance") && c.intro.includes("Ada 140 drakor komedi romantis sub indo"));
});
