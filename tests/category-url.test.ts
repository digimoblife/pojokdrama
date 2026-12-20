import test from "node:test";
import assert from "node:assert/strict";
import { CATEGORY_SLUGS, catalogHref, categoryBySlug, categoryHref } from "../src/lib/category-url";
import { CATEGORIES } from "../src/db/schema";

test("slug kategori unik dan bolak-balik", () => {
  const slugs = Object.values(CATEGORY_SLUGS);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const [c, s] of Object.entries(CATEGORY_SLUGS)) assert.equal(categoryBySlug(s!), c);
  assert.equal(categoryBySlug("tidak-ada"), undefined);
  // 18+ dan Lainnya sengaja tanpa path bersih.
  assert.deepEqual(CATEGORIES.filter((c) => !CATEGORY_SLUGS[c]), ["18+", "Lainnya"]);
});

test("categoryHref: path bersih, kecuali 18+ dan Lainnya", () => {
  assert.equal(categoryHref("Drama Korea"), "/drama-korea");
  assert.equal(categoryHref("Running Man"), "/running-man");
  assert.equal(categoryHref("18+"), "/katalog?kategori=18%2B");
  assert.equal(categoryHref("Lainnya"), "/katalog?kategori=Lainnya");
});

test("catalogHref: filter lain tetap query, halaman 1 tanpa ?page", () => {
  assert.equal(catalogHref({}), "/katalog");
  assert.equal(catalogHref({ q: "love" }, 2), "/katalog?q=love&page=2");
  assert.equal(catalogHref({ kategori: "Drama China", status: "ongoing" }), "/drama-china?status=ongoing");
  assert.equal(catalogHref({ kategori: "Drama Korea", genre: "Romance", tahun: "2025" }, 3), "/drama-korea?tahun=2025&genre=Romance&page=3");
  assert.equal(catalogHref({ kategori: "Variety Show", q: "running man" }, 1), "/variety-show?q=running%20man");
});
