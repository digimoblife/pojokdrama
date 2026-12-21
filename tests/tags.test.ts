import test from "node:test";
import assert from "node:assert/strict";
import { normalizeTag } from "../src/lib/tags";
import { cleanKategori } from "../src/lib/import";
import { slugify } from "../src/lib/slug";
import { genresOfTags } from "../src/lib/hubs";

test("normalizeTag: nama Indonesia dan varian menjadi tag Inggris yang dibaca hub genre", () => {
  assert.deepEqual(normalizeTag("Romantis"), ["Romance"]);
  assert.deepEqual(normalizeTag("Sejarah"), ["Historical"]);
  assert.deepEqual(normalizeTag("Komedi Romantis"), ["Romance", "Comedy"]);
  assert.deepEqual(normalizeTag("Sport"), ["Sports"]);
  assert.deepEqual(normalizeTag("Crime Distributor: Hive Media"), ["Crime"]);
  assert.deepEqual(normalizeTag("Period-1930"), ["Historical"]);
  assert.deepEqual(normalizeTag("Wuxia"), ["Wuxia"]);
});

test("cleanKategori: tag Indonesia dinormalisasi, distributor dibuang, tanpa duplikat", () => {
  const { tokens } = cleanKategori("Drama China|Sejarah|Romantis|Historical|Romance");
  assert.deepEqual(tokens, ["Drama China", "Historical", "Romance"]);
  const k = cleanKategori("Film Korea|Action|Comedy|Crime Distributor: Hive Media, Mindmark");
  assert.deepEqual(k.tokens, ["Film Korea", "Action", "Comedy", "Crime"]);
  assert.deepEqual(genresOfTags(cleanKategori("Kriminal|Misteri").tokens).map((g) => g.slug).sort(), ["kriminal", "misteri"]);
});

test("slugify: apostrof tidak memecah kata", () => {
  assert.equal(slugify("Yumi's Cells 3 2026"), "yumis-cells-3-2026");
  assert.equal(slugify("The King’s Warden"), "the-kings-warden");
  assert.equal(slugify("Love & Leashes"), "love-leashes");
});
