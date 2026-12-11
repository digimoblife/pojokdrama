import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

process.env.APP_SECRET = "x".repeat(20);

async function load() {
  // "server-only" melempar di luar bundler Next; stub-kan untuk tes.
  const Module = (await import("node:module")).default as unknown as { _load: (...a: unknown[]) => unknown };
  const orig = Module._load;
  Module._load = function (req: unknown, ...rest: unknown[]) { return req === "server-only" ? {} : orig.call(this, req, ...rest); };
  return await import("../src/lib/saweria");
}

const KEY = "stream-key-test";
const hook = { version: "2022.01", created_at: "2026-12-11T10:00:00Z", id: "47c6db26-0d71-41bf-8039-3b8def0e6ba1", amount_raw: 1000, cut: 50, donator_name: "PD-20261211-ABCD1234", donator_email: "a@example.com", donator_is_user: false, message: "x" };
const sig = (h = hook, k = KEY) => createHmac("sha256", k).update(`${h.version}${h.id}${h.amount_raw}${h.donator_name}${h.donator_email}`).digest("hex");

test("username divalidasi", async () => {
  const { validUsername } = await load();
  assert.ok(validUsername("digitalkan"));
  assert.ok(!validUsername("a/b"));
  assert.ok(!validUsername("../x"));
  assert.ok(!validUsername(""));
});

test("userId dibaca dari __NEXT_DATA__", async () => {
  const { parseUserId } = await load();
  const html = (id: unknown) => `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { data: { id } } } })}</script></html>`;
  assert.equal(parseUserId(html("e75143c8-f5a2-4d59-a306-7348e125d106")), "e75143c8-f5a2-4d59-a306-7348e125d106");
  assert.equal(parseUserId(html(123)), null);
  assert.equal(parseUserId(html("../etc")), null);
  assert.equal(parseUserId("<html></html>"), null);
});

test("status QRIS: kosong = lunas, galat/tak cocok tidak pernah lunas", async () => {
  const { interpretStatus } = await load();
  const id = "47c6db26-0d71-41bf-8039-3b8def0e6ba1";
  assert.deepEqual(interpretStatus(id, { data: { id, qr_string: "000201", amount_raw: 1000 } }), { state: "pending", qrString: "000201", amount: 1000 });
  assert.deepEqual(interpretStatus(id, { data: { id, qr_string: "", amount_raw: 1000 } }), { state: "paid", amount: 1000 });
  assert.equal(interpretStatus(id, { data: { id: "lain", qr_string: "", amount_raw: 1000 } }).state, "unknown");
  assert.equal(interpretStatus(id, { data: { id, amount_raw: 1000 } }).state, "unknown");
  assert.equal(interpretStatus(id, null).state, "unknown");
  assert.equal(interpretStatus(id, { error: "x" }).state, "unknown");
});

test("webhook: tanda tangan sah diterima", async () => {
  const { verifyHook } = await load();
  assert.equal(verifyHook(JSON.stringify(hook), sig(), KEY).id, hook.id);
});

test("webhook: ditolak bila tanda tangan salah, kunci salah, atau isi diubah", async () => {
  const { verifyHook } = await load();
  assert.throws(() => verifyHook(JSON.stringify(hook), null, KEY), /signature_missing/);
  assert.throws(() => verifyHook(JSON.stringify(hook), "abc", KEY), /signature_mismatch/);
  assert.throws(() => verifyHook(JSON.stringify(hook), sig(hook, "kunci-lain"), KEY), /signature_mismatch/);
  assert.throws(() => verifyHook(JSON.stringify({ ...hook, amount_raw: 999999 }), sig(), KEY), /signature_mismatch/);
  assert.throws(() => verifyHook("bukan json", sig(), KEY), /body_malformed/);
});
