import test from "node:test";
import assert from "node:assert/strict";
import { scheduleText } from "../src/lib/schedule";

const s = (o: Partial<{ timezone: string; days: string[]; time: string | null }> = {}) => ({ timezone: "Asia/Jakarta", days: ["tuesday", "monday"], time: "23:30", next_episode_at: null, ...o });

test("jadwal tayang: hari berurutan, jam, dan zona", () => {
  assert.equal(scheduleText(s(), true), "Tayang Senin dan Selasa 23.30 WIB");
  assert.equal(scheduleText(s({ days: ["friday", "wednesday", "monday"] }), true), "Tayang Senin, Rabu dan Jumat 23.30 WIB");
  assert.equal(scheduleText(s({ days: ["sunday"], timezone: "Asia/Makassar", time: "20:00" }), true), "Tayang Minggu 20.00 WITA");
});

test("jadwal kosong, tidak lengkap, atau serial tamat tidak ditampilkan", () => {
  assert.equal(scheduleText(null, true), null);
  assert.equal(scheduleText(s(), false), null);
  assert.equal(scheduleText(s({ days: [] }), true), null);
  assert.equal(scheduleText(s({ timezone: "Asia/Seoul" }), true), "Tayang Senin dan Selasa");
  assert.equal(scheduleText(s({ time: null }), true), "Tayang Senin dan Selasa");
});

test("jam berbeda per hari ditampilkan per hari", () => {
  const e = { timezone: "Asia/Jakarta", days: ["saturday", "sunday"], time: "23:00", next_episode_at: null, entries: [{ day: "sunday", time: "22:00" }, { day: "saturday", time: "23:00" }] };
  assert.equal(scheduleText(e, true), "Tayang Sabtu 23.00 dan Minggu 22.00 WIB");
  const same = { ...e, entries: [{ day: "saturday", time: "23:00" }, { day: "sunday", time: "23:00" }] };
  assert.equal(scheduleText(same, true), "Tayang Sabtu dan Minggu 23.00 WIB");
});
