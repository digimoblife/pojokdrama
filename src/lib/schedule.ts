import type { TitleSchedule } from "@/db/schema";

const DAY_ID: Record<string, string> = { monday: "Senin", tuesday: "Selasa", wednesday: "Rabu", thursday: "Kamis", friday: "Jumat", saturday: "Sabtu", sunday: "Minggu" };
const ORDER = Object.keys(DAY_ID);
const ZONE: Record<string, string> = { "Asia/Jakarta": "WIB", "Asia/Pontianak": "WIB", "Asia/Makassar": "WITA", "Asia/Jayapura": "WIT" };

/** "Tayang Senin dan Selasa 23.30 WIB". Hanya untuk serial yang masih berjalan dan jadwalnya lengkap; tidak pernah menebak. */
export function scheduleText(s: TitleSchedule | null | undefined, ongoing: boolean): string | null {
  if (!s || !ongoing) return null;
  const zone0 = ZONE[s.timezone];
  // Jam berbeda per hari: "Tayang Sabtu 23.00 dan Minggu 22.00 WIB".
  const en = (s.entries ?? []).filter((e) => e.time && ORDER.includes(e.day)).sort((a, b) => ORDER.indexOf(a.day) - ORDER.indexOf(b.day));
  if (zone0 && en.length >= 2 && new Set(en.map((e) => e.time)).size > 1) {
    const parts = en.map((e) => `${DAY_ID[e.day]} ${e.time!.replace(":", ".")}`);
    return `Tayang ${parts.slice(0, -1).join(", ")} dan ${parts[parts.length - 1]} ${zone0}`;
  }
  const days = ORDER.filter((d) => s.days.includes(d)).map((d) => DAY_ID[d]);
  if (!days.length) return null;
  const list = days.length === 1 ? days[0] : `${days.slice(0, -1).join(", ")} dan ${days[days.length - 1]}`;
  const zone = ZONE[s.timezone];
  // Jam hanya ditampilkan bila zona waktunya dikenal; tanpa itu hari saja yang aman.
  const time = s.time && zone ? ` ${s.time.replace(":", ".")} ${zone}` : "";
  return `Tayang ${list}${time}`;
}
