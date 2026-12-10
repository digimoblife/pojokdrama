import assert from "node:assert/strict";
import { test } from "node:test";

// safeNext tidak mengimpor next/headers pada saat dijalankan, tetapi modulnya mengimpor; salin logikanya lewat impor dinamis.
test("safeNext hanya menerima jalur di situs ini", async () => {
  const { safeNext } = await import("../src/lib/age");
  assert.equal(safeNext("/series/x?ep=2"), "/series/x?ep=2");
  assert.equal(safeNext("//evil.example"), "/");
  assert.equal(safeNext("https://evil.example"), "/");
  assert.equal(safeNext("/\\evil.example"), "/");
  assert.equal(safeNext(undefined), "/");
  assert.equal(safeNext("/" + "a".repeat(400)), "/");
});
