import { test } from "node:test";
import assert from "node:assert/strict";
import { deviceOf, isKind, isStatus, ticketNo } from "../src/lib/tickets-core";

test("deviceOf meringkas User-Agent", () => {
  assert.equal(deviceOf("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36"), "HP · Android · Chrome");
  assert.equal(deviceOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.4 Safari/605.1.15"), "Desktop · macOS · Safari");
});

test("jenis dan status divalidasi", () => {
  assert.ok(isKind("playback") && !isKind("hack"));
  assert.ok(isStatus("waiting_user") && !isStatus("x"));
  assert.equal(ticketNo(42), "T-42");
});
