import { test } from "node:test";
import assert from "node:assert/strict";
import { botName, classifySource, cleanPath, deviceOf, pageOf } from "../src/lib/analytics-core";

const CHROME_ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const GOOGLEBOT = "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

test("botName: browser bukan bot, crawler dikenali", () => {
  assert.equal(botName(CHROME_ANDROID), null);
  assert.equal(botName(MAC), null);
  assert.equal(botName(GOOGLEBOT), "Googlebot");
  assert.equal(botName("Mozilla/5.0 (compatible; bingbot/2.0)"), "Bingbot");
  assert.equal(botName("curl/8.4.0"), "Lainnya");
  assert.equal(botName(""), "Tanpa User-Agent");
});

test("deviceOf", () => {
  assert.equal(deviceOf(CHROME_ANDROID), "mobile");
  assert.equal(deviceOf(IPAD), "tablet");
  assert.equal(deviceOf(MAC), "desktop");
});

test("classifySource: kelompok referer dan UTM", () => {
  const site = "pojokdrama.com";
  assert.equal(classifySource("", "", site).group, "direct");
  assert.equal(classifySource("https://pojokdrama.com/katalog", "", site).group, "internal");
  assert.equal(classifySource("https://www.pojokdrama.com/", "", site).group, "internal");
  const g = classifySource("https://www.google.co.id/", "", site);
  assert.deepEqual([g.group, g.host], ["search", "google.co.id"]);
  assert.equal(classifySource("https://l.facebook.com/l.php?u=x", "", site).group, "social");
  assert.equal(classifySource("https://t.co/abc", "", site).group, "social");
  assert.equal(classifySource("https://blog.contoh.id/post", "", site).group, "other");
  const k = classifySource("https://www.bing.com/search?q=Drama+Korea+Sub+Indo", "", site);
  assert.deepEqual([k.group, k.keyword], ["search", "drama korea sub indo"]);
  // UTM menang atas referer, termasuk navigasi dari kampanye ke situs sendiri.
  const u = classifySource("", "?utm_source=TikTok&utm_campaign=Promo12", site);
  assert.deepEqual([u.group, u.utm?.utm_source, u.utm?.utm_campaign], ["social", "tiktok", "promo12"]);
  assert.equal(classifySource("", "?utm_source=newsletter", site).group, "other");
  assert.equal(classifySource("bukan url", "", site).group, "direct");
});

test("pageOf dan cleanPath", () => {
  assert.deepEqual(pageOf("/series/dokter-malam-hari-2026"), { kind: "series", slug: "dokter-malam-hari-2026" });
  assert.deepEqual(pageOf("/film/hari-terakhir-di-busan-2026/"), { kind: "film", slug: "hari-terakhir-di-busan-2026" });
  assert.deepEqual(pageOf("/katalog"), { kind: "other", slug: null });
  assert.equal(cleanPath("/series/x?ep=2#t"), "/series/x");
  assert.equal(cleanPath("//evil.com"), null);
  assert.equal(cleanPath("https://evil.com"), null);
  assert.equal(cleanPath(42), null);
});
