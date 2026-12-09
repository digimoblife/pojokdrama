import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

process.env.APP_SECRET = "x".repeat(20);

const SECRET = "whsec_test_secret";
const SECRETS = [{ env: "sandbox" as const, secret: SECRET }, { env: "live" as const, secret: "whsec_live_secret" }];
const body = JSON.stringify({ id: "evt_1", object: "event", type: "invoice.paid", environment: "sandbox", createdAt: "", data: { id: "INV-PKT-1", referenceId: "PD-1", amount: 15000 } });
const sig = (t: number, b = body, s = SECRET) => `t=${t},v1=${createHmac("sha256", s).update(`${t}.${b}`).digest("hex")}`;

async function load() {
  // "server-only" melempar di luar bundler Next; stub-kan untuk tes.
  const Module = (await import("node:module")).default as unknown as { _load: (...a: unknown[]) => unknown };
  const orig = Module._load;
  Module._load = function (req: unknown, ...rest: unknown[]) { return req === "server-only" ? {} : orig.call(this, req, ...rest); };
  return await import("../src/lib/poketo");
}

test("webhook sah diterima", async () => {
  const { verifyWebhook } = await load();
  const now = Date.now();
  assert.equal(verifyWebhook(body, sig(Math.floor(now / 1000)), SECRETS, now).type, "invoice.paid");
});

test("tanda tangan salah, body diubah, dan timestamp basi ditolak", async () => {
  const { verifyWebhook } = await load();
  const now = Date.now(), t = Math.floor(now / 1000);
  assert.throws(() => verifyWebhook(body, sig(t, body, "whsec_lain"), SECRETS, now), /mismatch/);
  assert.throws(() => verifyWebhook(body.replace("15000", "1"), sig(t), SECRETS, now), /mismatch/);
  assert.throws(() => verifyWebhook(body, sig(t - 600), SECRETS, now), /stale/);
  assert.throws(() => verifyWebhook(body, null, SECRETS, now), /malformed/);
});

test("event sandbox yang ditandatangani secret live ditolak", async () => {
  const { verifyWebhook } = await load();
  const now = Date.now(), t = Math.floor(now / 1000);
  assert.throws(() => verifyWebhook(body, sig(t, body, "whsec_live_secret"), SECRETS, now), /environment/);
});

test("enkripsi rahasia: bolak-balik, acak per panggilan, dan rusak terdeteksi", async () => {
  const Module = (await import("node:module")).default as unknown as { _load: (...a: unknown[]) => unknown };
  const orig = Module._load;
  Module._load = function (req: unknown, ...rest: unknown[]) { return req === "server-only" ? {} : orig.call(this, req, ...rest); };
  const { encryptSecret, decryptSecret } = await import("../src/lib/secrets");
  const a = encryptSecret("sk_test_abc"), b = encryptSecret("sk_test_abc");
  assert.notEqual(a, b);
  assert.equal(decryptSecret(a), "sk_test_abc");
  assert.equal(decryptSecret(a.slice(0, -2) + "xx"), null);
  assert.equal(decryptSecret("plain"), null);
});
