import { EPISODE_STATUSES, type EpisodeStatus, type TitleSchedule } from "@/db/schema";

/* Validasi payload sinkronisasi (tanpa pustaka luar). Hasilnya bentuk bersih yang dipakai sync.ts. */

export const MAX_TITLES = 50;
export const MAX_EPISODES = 500;
export const CLEARABLE = ["director", "cast", "synopsis", "poster_url", "schedule", "release_date"] as const;
export type Clearable = (typeof CLEARABLE)[number];
export const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;

export type EpisodeIn = {
  label: string; position: number | null; url480: string; url720: string;
  status: EpisodeStatus; freeAt: Date | null; releasedAt: Date | null;
};
export type TitleIn = {
  sourceSlug: string; sourceUrl: string | null; title: string; originalTitle: string | null; year: number;
  synopsis: string | null; categories: string[]; director: string | null; cast: string[]; posterUrl: string | null;
  releaseDate: string | null; totalEpisodes: number | null; availableEpisodes: number | null;
  status: "ongoing" | "completed" | "unknown"; schedule: TitleSchedule | null; clearFields: Clearable[]; episodes: EpisodeIn[];
  /** null = diturunkan dari kategori (Film ...) atau jumlah episode. */
  type: "film" | "series" | null; country: string | null; url480: string; url720: string;
};
export type SyncIn = { source: string; mode: "upsert"; titles: TitleIn[] };
export type Detail = { path: string; message: string };

const obj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const optStr = (v: unknown) => str(v) || null;

export function validateSync(body: unknown, now = new Date()): { ok: true; value: SyncIn } | { ok: false; details: Detail[] } {
  const d: Detail[] = [];
  const bad = (path: string, message: string) => { d.push({ path, message }); };
  if (!obj(body)) return { ok: false, details: [{ path: "", message: "Body harus berupa objek JSON" }] };
  const source = str(body.source).toLowerCase();
  if (!/^[a-z0-9_-]{1,40}$/.test(source)) bad("source", "source wajib diisi (huruf kecil, angka, - atau _)");
  if (body.mode !== undefined && body.mode !== "upsert") bad("mode", 'hanya mode "upsert" yang didukung');
  if (!Array.isArray(body.titles) || !body.titles.length) { bad("titles", "titles wajib berupa daftar dan tidak boleh kosong"); return { ok: false, details: d }; }
  if (body.titles.length > MAX_TITLES) bad("titles", `Maksimum ${MAX_TITLES} judul per permintaan`);
  const maxYear = now.getFullYear() + 1;
  let epTotal = 0;
  const seenSlug = new Set<string>();
  const titles: TitleIn[] = [];

  body.titles.slice(0, MAX_TITLES).forEach((raw, i) => {
    const p = `titles[${i}]`;
    if (!obj(raw)) return bad(p, "harus berupa objek");
    const sourceSlug = str(raw.source_slug);
    if (!sourceSlug || sourceSlug.length > 200) bad(`${p}.source_slug`, "source_slug wajib diisi (maksimum 200 karakter)");
    else if (seenSlug.has(sourceSlug)) bad(`${p}.source_slug`, "source_slug ganda dalam satu permintaan");
    seenSlug.add(sourceSlug);
    const title = str(raw.title);
    if (!title || title.length > 300) bad(`${p}.title`, "title wajib diisi (maksimum 300 karakter)");
    const year = Number(raw.year);
    if (!Number.isInteger(year) || year < 1900 || year > maxYear) bad(`${p}.year`, `year harus bilangan bulat 1900 sampai ${maxYear}`);
    const categories = Array.isArray(raw.categories) ? raw.categories.map(str).filter(Boolean) : [];
    if (raw.categories !== undefined && !Array.isArray(raw.categories)) bad(`${p}.categories`, "harus berupa daftar teks");
    const cast = Array.isArray(raw.cast) ? raw.cast.map(str).filter(Boolean).slice(0, 60) : [];
    const releaseDate = optStr(raw.release_date);
    if (releaseDate && !/^\d{4}-\d{2}-\d{2}$/.test(releaseDate)) bad(`${p}.release_date`, "format YYYY-MM-DD");
    const intOrNull = (k: string, max: number) => {
      const v = raw[k];
      if (v === undefined || v === null || v === "") return null;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > max) { bad(`${p}.${k}`, `harus bilangan bulat 0 sampai ${max}`); return null; }
      return n;
    };
    const totalEpisodes = intOrNull("total_episodes", 1000);
    const availableEpisodes = intOrNull("available_episodes", 1000);
    let type: "film" | "series" | null = null;
    if (raw.type !== undefined && raw.type !== null && raw.type !== "") {
      const v = str(raw.type).toLowerCase();
      if (v === "film" || v === "movie") type = "film"; else if (v === "series" || v === "serial") type = "series";
      else bad(`${p}.type`, 'salah satu dari: "series", "film"');
    }
    const country = optStr(raw.country);
    const url480 = str(raw.url_480), url720 = str(raw.url_720);
    const status = raw.status === undefined || raw.status === null ? "unknown" : raw.status;
    if (status !== "ongoing" && status !== "completed" && status !== "unknown") bad(`${p}.status`, "ongoing, completed, atau unknown");

    let schedule: TitleSchedule | null = null;
    if (raw.schedule !== undefined && raw.schedule !== null) {
      const s = raw.schedule;
      if (!obj(s)) bad(`${p}.schedule`, "harus berupa objek");
      else {
        let days = Array.isArray(s.days) ? s.days.map((x) => str(x).toLowerCase()) : [];
        const entries: { day: string; time: string | null }[] = [];
        if (s.entries !== undefined) {
          if (!Array.isArray(s.entries)) bad(`${p}.schedule.entries`, "harus berupa daftar {day, time}");
          else s.entries.forEach((en, k) => {
            const day = obj(en) ? str(en.day).toLowerCase() : "", tm = obj(en) ? optStr(en.time) : null;
            if (!(DAYS as readonly string[]).includes(day)) return bad(`${p}.schedule.entries[${k}].day`, `hari: ${DAYS.join(", ")}`);
            if (tm && !/^([01]\d|2[0-3]):[0-5]\d$/.test(tm)) return bad(`${p}.schedule.entries[${k}].time`, "format HH:MM");
            if (!entries.some((x) => x.day === day)) entries.push({ day, time: tm });
          });
        }
        if (!days.length && entries.length) days = entries.map((x) => x.day);
        if (days.some((x) => !(DAYS as readonly string[]).includes(x))) bad(`${p}.schedule.days`, `hari: ${DAYS.join(", ")}`);
        const time = optStr(s.time);
        if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) bad(`${p}.schedule.time`, "format HH:MM");
        const tz = str(s.timezone);
        if (!tz) bad(`${p}.schedule.timezone`, "timezone wajib diisi bila jadwal ada");
        const next = optStr(s.next_episode_at);
        if (next && Number.isNaN(Date.parse(next))) bad(`${p}.schedule.next_episode_at`, "harus waktu ISO 8601");
        // Jadwal tanpa hari dan jam sama dengan tidak ada jadwal: jangan simpan tebakan kosong.
        if (tz && (days.length || time || next)) schedule = { timezone: tz, days, time, next_episode_at: next, ...(entries.length ? { entries } : {}) };
      }
    }
    const clearFields: Clearable[] = [];
    if (raw.clear_fields !== undefined) {
      if (!Array.isArray(raw.clear_fields)) bad(`${p}.clear_fields`, "harus berupa daftar");
      else for (const c of raw.clear_fields) {
        if ((CLEARABLE as readonly string[]).includes(c as string)) clearFields.push(c as Clearable);
        else bad(`${p}.clear_fields`, `hanya boleh: ${CLEARABLE.join(", ")}`);
      }
    }

    const episodes: EpisodeIn[] = [];
    const seenLabel = new Set<string>();
    if (raw.episodes !== undefined && !Array.isArray(raw.episodes)) bad(`${p}.episodes`, "harus berupa daftar");
    (Array.isArray(raw.episodes) ? raw.episodes : []).forEach((e, j) => {
      const q = `${p}.episodes[${j}]`;
      if (++epTotal > MAX_EPISODES) { if (epTotal === MAX_EPISODES + 1) bad("titles", `Maksimum ${MAX_EPISODES} episode per permintaan`); return; }
      if (!obj(e)) return bad(q, "harus berupa objek");
      const label = typeof e.label === "number" ? String(e.label) : str(e.label);
      if (!label) return bad(`${q}.label`, "label wajib diisi");
      if (label.length > 40) return bad(`${q}.label`, "label maksimum 40 karakter");
      if (seenLabel.has(label.toLowerCase())) return bad(`${q}.label`, `label "${label}" ganda dalam satu judul`);
      seenLabel.add(label.toLowerCase());
      let position: number | null = null;
      if (e.position !== undefined && e.position !== null && e.position !== "") {
        position = Number(e.position);
        if (!Number.isInteger(position) || position < 1 || position > 100000) { bad(`${q}.position`, "harus bilangan bulat mulai 1"); position = null; }
      }
      const st = e.status === undefined || e.status === null ? "ok" : e.status;
      if (!(EPISODE_STATUSES as readonly unknown[]).includes(st)) { bad(`${q}.status`, `salah satu dari: ${EPISODE_STATUSES.join(", ")}`); return; }
      const date = (k: string) => {
        const v = optStr(e[k]);
        if (!v) return null;
        const t = Date.parse(v);
        if (Number.isNaN(t)) { bad(`${q}.${k}`, "harus waktu ISO 8601"); return null; }
        return new Date(t);
      };
      episodes.push({
        label, position, url480: str(e.url_480), url720: str(e.url_720), status: st as EpisodeStatus,
        freeAt: date("free_at"), releasedAt: date("released_at"),
      });
    });

    titles.push({
      sourceSlug, sourceUrl: optStr(raw.source_url), title, originalTitle: optStr(raw.original_title), year,
      synopsis: optStr(raw.synopsis), categories, director: optStr(raw.director), cast, posterUrl: optStr(raw.poster_url),
      releaseDate, totalEpisodes, availableEpisodes, status: status as TitleIn["status"], schedule, clearFields, episodes,
      type, country, url480, url720,
    });
  });
  if (d.length) return { ok: false, details: d };
  return { ok: true, value: { source, mode: "upsert", titles } };
}
