import test from "node:test";
import assert from "node:assert/strict";
import { priceFor } from "../src/lib/pricing";

const plan = { price: 39000, newUserPrice: 25000 };

test("pembeli pertama mendapat harga pengguna baru", () => {
  assert.deepEqual(priceFor(plan, true), { amount: 25000, kind: "new_user", listPrice: 39000 });
});
test("pembeli lama (perpanjangan) memakai harga normal", () => {
  assert.deepEqual(priceFor(plan, false), { amount: 39000, kind: "normal", listPrice: 39000 });
});
test("paket tanpa harga pengguna baru tetap normal", () => {
  assert.equal(priceFor({ price: 39000, newUserPrice: null }, true).kind, "normal");
});
test("harga pengguna baru tidak lebih murah dari normal diabaikan", () => {
  assert.equal(priceFor({ price: 39000, newUserPrice: 39000 }, true).amount, 39000);
  assert.equal(priceFor({ price: 39000, newUserPrice: 50000 }, true).amount, 39000);
  assert.equal(priceFor({ price: 39000, newUserPrice: 0 }, true).amount, 39000);
});

import { promoSummary } from "../src/lib/pricing";
const mk = (code: string, price: number, nu: number | null, extra = {}) => ({ code, name: code, price, newUserPrice: nu, ...extra });

test("promoSummary: tanpa harga pengguna baru = null", () => {
  assert.equal(promoSummary([mk("d7", 15000, null), mk("d30", 39000, null)]), null);
});
test("promoSummary: memilih hemat terbesar dan mencatat harga terendah", () => {
  const r = promoSummary([mk("d7", 15000, 12000), mk("d30", 39000, 25000), mk("d90", 99000, null)])!;
  assert.equal(r.code, "d30");
  assert.equal(r.savePct, 36);
  assert.equal(r.from, 12000);
  assert.deepEqual(r.items.map((i) => i.code), ["d7", "d30"]);
});
test("promoSummary: paket nonaktif diabaikan", () => {
  assert.equal(promoSummary([mk("d30", 39000, 25000, { isActive: false })]), null);
});
test("promoSummary: 90 hari dan lifetime ikut dalam daftar promo", () => {
  const r = promoSummary([mk("d30", 39000, 25000), mk("d90", 99000, 59000), mk("lifetime", 249000, 149000, { isLifetime: true })])!;
  assert.deepEqual(r.items.map((i) => i.code).sort(), ["d30", "d90", "lifetime"]);
  assert.equal(r.code, "d90"); // hemat sama-sama 40%, harga promo lebih murah menang
  assert.equal(r.items.find((i) => i.code === "lifetime")!.savePct, 40);
});
