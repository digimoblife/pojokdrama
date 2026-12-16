import test from "node:test";
import assert from "node:assert/strict";
import { normalizePopup, parsePopupLink, popupShown, popupVersion, POPUP_DEFAULT, POPUP_FILE } from "../src/lib/popup-core";

test("parsePopupLink: path internal dan https diterima", () => {
  assert.equal(parsePopupLink("/harga#pengguna-baru"), "/harga#pengguna-baru");
  assert.equal(parsePopupLink("https://contoh.com/promo?a=1"), "https://contoh.com/promo?a=1");
  assert.equal(parsePopupLink("  "), "");
});
test("parsePopupLink: skema berbahaya dan bentuk aneh ditolak", () => {
  for (const x of ["javascript:alert(1)", "data:text/html,x", "http://contoh.com", "//evil.com", "/a b", "https://localhost", "contoh.com", "/\\evil", "https://a.com/\"x"]) {
    assert.equal(parsePopupLink(x), null, x);
  }
});
test("normalizePopup: kosong memakai bawaan, nilai rusak diabaikan", () => {
  assert.deepEqual(normalizePopup(undefined), POPUP_DEFAULT);
  const n = normalizePopup({ enabled: false, hours: 0, audience: "x", link: "javascript:1" });
  assert.equal(n.enabled, false);
  assert.equal(n.hours, 24);
  assert.equal(n.audience, "new");
  assert.equal(n.link, "");
});
test("popupShown: audiens dan premium", () => {
  const c = { ...POPUP_DEFAULT };
  assert.equal(popupShown(c, { premium: false, newBuyer: true }), true);
  assert.equal(popupShown(c, { premium: false, newBuyer: false }), false);
  assert.equal(popupShown({ ...c, audience: "all" }, { premium: false, newBuyer: false }), true);
  assert.equal(popupShown({ ...c, audience: "all" }, { premium: true, newBuyer: true }), false);
  assert.equal(popupShown({ ...c, enabled: false }, { premium: false, newBuyer: true }), false);
  assert.equal(popupShown({ ...c, image: "" }, { premium: false, newBuyer: true }), false);
});
test("popupVersion berubah bila gambar atau tujuan berganti", () => {
  const a = popupVersion({ image: "/a.webp", link: "/x" });
  assert.notEqual(a, popupVersion({ image: "/b.webp", link: "/x" }));
  assert.notEqual(a, popupVersion({ image: "/a.webp", link: "/y" }));
  assert.equal(a, popupVersion({ image: "/a.webp", link: "/x" }));
});
test("POPUP_FILE hanya nama berhash", () => {
  assert.ok(POPUP_FILE.test("popup-0123456789ab.webp"));
  assert.ok(!POPUP_FILE.test("../popup-0123456789ab.webp"));
  assert.ok(!POPUP_FILE.test("popup-x.webp"));
});
