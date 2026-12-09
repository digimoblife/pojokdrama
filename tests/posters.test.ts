import { test } from "node:test";
import assert from "node:assert/strict";
import { isBlocked } from "../src/lib/netguard";

test("alamat internal ditolak", () => {
  for (const a of ["127.0.0.1", "10.1.2.3", "172.20.0.5", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1"]) {
    assert.equal(isBlocked(a), true, a);
  }
});

test("alamat publik diizinkan", () => {
  for (const a of ["84.17.38.250", "1.1.1.1", "8.8.8.8", "172.32.0.1", "2400:52e0:1e00:2::1331:1", "2606:4700::1111", "::ffff:1.1.1.1"]) {
    assert.equal(isBlocked(a), false, a);
  }
});
