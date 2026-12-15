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

/* Token dan tanda tangan hasil harus kompatibel dengan Worker (qris-worker/src/auth.ts). */
const SECRET = "worker-secret-123456";

/* Format yang dibaca Worker (qris-worker/src/auth.ts readToken): `${base64url(JSON)}.${hex(HMAC(secret, "tok." + base64url))}`. */
const hex = (secret: string, msg: string) => createHmac("sha256", secret).update(msg).digest("hex");

test("QRIS: token berformat yang dibaca Worker, memuat kedaluwarsa singkat", async () => {
  const { makeQrisToken, TOKEN_TTL_SEC } = await load();
  const now = 1_800_000_000;
  const t = { inv: "PD-20261213-ABCD1234", amt: 49000, u: "digitalkan", m: "a@b.c PD-20261213-ABCD1234" };
  const [p, sig] = makeQrisToken(SECRET, t, now).split(".");
  assert.equal(sig, hex(SECRET, `tok.${p}`));
  assert.deepEqual(JSON.parse(Buffer.from(p, "base64url").toString()), { ...t, exp: now + TOKEN_TTL_SEC });
  assert.ok(TOKEN_TTL_SEC <= 300);
  assert.notEqual(makeQrisToken("rahasia-lain-0000000", t, now).split(".")[1], sig);
});

test("QRIS: tanda tangan hasil Worker diverifikasi, dan terikat pada invoice, id, dan nominal", async () => {
  const { verifyAttestation } = await load();
  const inv = "PD-20261213-ABCD1234", id = "47c6db26-0d71-41bf-8039-3b8def0e6ba1";
  const att = hex(SECRET, `res.${inv}|${id}|49000`); // bentuk yang dikeluarkan Worker (attest)
  assert.ok(verifyAttestation(SECRET, inv, id, 49000, att));
  assert.ok(!verifyAttestation(SECRET, inv, id, 1000, att), "nominal lain");
  assert.ok(!verifyAttestation(SECRET, "PD-20261213-FFFFFFFF", id, 49000, att), "invoice lain");
  assert.ok(!verifyAttestation(SECRET, inv, "47c6db26-0d71-41bf-8039-000000000000", 49000, att), "id lain");
  assert.ok(!verifyAttestation("rahasia-lain-0000000", inv, id, 49000, att), "rahasia lain");
  assert.ok(!verifyAttestation(SECRET, inv, id, 49000, ""));
});

test("QRIS: workerCfg butuh URL dan rahasia minimal 16 karakter", async () => {
  const { workerCfg } = await load();
  delete process.env.QRIS_WORKER_URL; delete process.env.QRIS_WORKER_SECRET;
  assert.equal(workerCfg(), null);
  process.env.QRIS_WORKER_URL = "https://w.test/"; process.env.QRIS_WORKER_SECRET = "pendek";
  assert.equal(workerCfg(), null);
  process.env.QRIS_WORKER_SECRET = SECRET;
  assert.deepEqual(workerCfg(), { url: "https://w.test", secret: SECRET });
  delete process.env.QRIS_WORKER_URL; delete process.env.QRIS_WORKER_SECRET;
});

test("username divalidasi", async () => {
  const { validUsername } = await load();
  assert.ok(validUsername("digitalkan"));
  assert.ok(!validUsername("a/b") && !validUsername("../x") && !validUsername(""));
});
