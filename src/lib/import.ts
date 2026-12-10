/* Parser dan validator impor katalog (PRD 6.2). Murni (tanpa akses database) agar mudah diuji.
   Parameter: Judul, Tahun, Kategori, Sutradara, Pemeran, Sinopsis, Episode, URL video 480, URL video 720, URL poster, Tanggal rilis.
   Satu baris = satu film atau satu episode. Episode kosong = film. */
import { CATEGORIES, type Category } from "@/db/schema";
import { cleanTitle } from "./title-clean";
import { looksCut } from "./seo-text";

export const IMPORT_COLUMNS = [
  { label: "Judul", key: "judul", required: true, rule: "Teks. Judul resmi yang tampil di situs", example: "Cahaya di Ujung Jalan" },
  { label: "Tahun", key: "tahun", required: false, rule: "4 digit (mis. 2016). Bila kosong diambil dari tanggal rilis, atau diisi tahun ini dengan peringatan", example: "2026" },
  { label: "Kategori", key: "kategori", required: true, rule: "12 kategori. Boleh beberapa nilai dipisah | atau ;, misalnya 2026|Action|Drama Korea|Romance. Nilai yang cocok dengan 12 kategori menjadi kategori utama (bila tidak ada, jadi Lainnya); sisanya disimpan sebagai tag", example: "Drama Korea" },
  { label: "Sutradara", key: "sutradara", required: false, rule: "Teks. Beberapa nama dipisah koma", example: "Kim Do-yoon" },
  { label: "Pemeran", key: "pemeran", required: false, rule: "Teks. Beberapa nama dipisah koma atau titik koma (CSV: beri tanda kutip)", example: "Han Seo-jin, Lee Min-ho" },
  { label: "Sinopsis", key: "sinopsis", required: false, rule: "Teks. Disarankan diisi (dipakai untuk SEO)", example: "Seorang guru kembali ke kampung halaman..." },
  { label: "Episode", key: "episode", required: false, rule: "Angka bulat mulai 1. Kosong = film. Di kategori Film kolom ini diabaikan", example: "1" },
  { label: "URL video 480", key: "url_video_480", required: false, rule: "URL mp4 origin, diawali http:// atau https://. Bila kosong dipakai URL 720", example: "http://video.example.test/cdj-1-480.mp4" },
  { label: "URL video 720", key: "url_video_720", required: false, rule: "URL mp4 origin, diawali http:// atau https://. Bila kosong dipakai URL 480", example: "http://video.example.test/cdj-1-720.mp4" },
  { label: "URL poster", key: "url_poster", required: false, rule: "URL gambar, diawali http:// atau https://", example: "https://img.example.test/cdj.jpg" },
  { label: "Tanggal rilis", key: "tanggal_rilis", required: false, rule: "Tanggal judul tayang, format YYYY-MM-DD (misalnya 2026-11-28) atau DD/MM/YYYY. Cukup sekali per judul; bila berbeda antar episode, dipakai yang paling baru. Dipakai untuk urutan Baru Tayang", example: "2026-11-28" },
] as const;

/** Nama kolom lain yang sering dipakai, disamakan ke kunci baku. */
const KEY_ALIASES: Record<string, string> = { release_date: "tanggal_rilis", rilis: "tanggal_rilis", tgl_rilis: "tanggal_rilis", tanggal_tayang: "tanggal_rilis" };

/** Terima YYYY-MM-DD, YYYY/MM/DD, DD/MM/YYYY, DD-MM-YYYY, dan awalan ISO (2026-11-28T10:00:00Z).
    Mengembalikan "YYYY-MM-DD", atau null bila tidak valid. */
export function parseReleaseDate(v: string, now = new Date()): string | null {
  const s = v.trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(s);
  let y: number, mo: number, d: number;
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s))) [d, mo, y] = [+m[1], +m[2], +m[3]];
  else return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  if (y < 1950 || dt.getTime() > now.getTime() + 366 * 86400e3) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export type EpisodePlan = { number: number; url480: string; url720: string };
export type TitlePlan = {
  title: string;
  year: number;
  category: Category;
  type: "film" | "series";
  director: string | null;
  cast: string[];
  overview: string | null;
  posterUrl: string | null;
  /** YYYY-MM-DD, tanggal paling baru dari baris-baris judul ini. */
  releaseDate: string | null;
  tags: string[];
  /** Film: satu entri dengan number 0. */
  episodes: EpisodePlan[];
  rows: number;
  warnings: string[];
};
export type Rejected = { line: number; title: string; message: string };
export type ImportResult =
  | { error: string }
  | { rowsRead: number; titles: TitlePlan[]; rejected: Rejected[] };

export const MAX_IMPORT_ROWS = 20000;
const HTTP = /^https?:\/\//i;
const MP4 = /\.mp4(\?.*)?$/i;

/** Parser CSV dengan tanda kutip ganda dan pemisah yang bisa dipilih. */
export function parseCsv(text: string, delim: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cur); rows.push(row); row = []; cur = "";
    } else cur += c;
  }
  if (cur.length || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

/** Excel berbahasa Indonesia menyimpan CSV dengan titik koma. Deteksi dari baris judul. */
export function detectDelimiter(text: string): "," | ";" {
  const first = text.split(/\r?\n/)[0] ?? "";
  let q = false, c = 0, s = 0;
  for (const ch of first) {
    if (ch === '"') q = !q;
    else if (!q) { if (ch === ",") c++; else if (ch === ";") s++; }
  }
  return s > c ? ";" : ",";
}

const normKey = (k: string) => {
  const n = String(k).trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  return KEY_ALIASES[n] ?? n;
};

/** Pemeran dipisah koma, atau titik koma bila ada (mis. "A - Peran; B - Peran"). */
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const META = /\s*(?:Release Date|Runtime|Duration|Language|Country|Episodes|Network|Writer|Screenwriter|Director|Broadcast)\s*:.*$/i;

/** Kolom kategori hasil salin dari situs lain sering membawa metadata mentah, misalnya
    "Youth Release Date: September 13" | "2025 -- Runtime: Sat 22:40 Language: Korean Country: South Korea".
    Ambil tanggal rilisnya (bila ada), lalu sisakan nama genre saja: tanpa metadata, tanpa potongan angka,
    kapitalisasi seragam (crime menjadi Crime), dan tanpa duplikat. */
export function cleanKategori(raw: string): { tokens: string[]; releaseDate: string | null } {
  let releaseDate: string | null = null;
  const m = /Release Date:\s*([A-Za-z]{3,})\.?\s+(\d{1,2})\b[^|;\d]*?(?:[-–][^|;]*?)?[\s,|;]*(\d{4})/i.exec(raw);
  if (m) {
    const mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    if (mo >= 0) releaseDate = parseReleaseDate(`${m[3]}-${mo + 1}-${m[2]}`);
  }
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const part of raw.split(/[|;]/)) {
    for (const piece of part.replace(META, "").split(/\s*,\s*|\s+\/\s+/)) {
      const x = piece.trim();
      if (!x || (x !== "18+" && /^[\d\s\-–.,:]/.test(x)) || x.length > 40) continue;
      const tag = /[a-z]/.test(x) && x === x.toLowerCase() ? x.replace(/\b\w/g, (c) => c.toUpperCase()) : x;
      if (seen.has(tag.toLowerCase())) continue;
      seen.add(tag.toLowerCase());
      tokens.push(tag);
    }
  }
  return { tokens, releaseDate };
}

/** "Writer: Kim A Network: MBN" atau "Director: Kim A" menjadi "Kim A" / null. */
export function cleanDirector(v: string): string | null {
  const md = /\bDirector\s*:\s*(.+)$/i.exec(v);
  const s = md ? md[1] : v;
  if (/^\s*(?:Writer|Screenwriter|Network)\s*:/i.test(s)) return null;
  return s.replace(META, "").trim() || null;
}

export function splitCast(v: string): string[] {
  return v.split(v.includes(";") ? ";" : ",").map((x) => x.trim()).filter(Boolean);
}

export function categoryMap() {
  const m = new Map<string, Category>();
  for (const c of CATEGORIES) m.set(c.toLowerCase(), c);
  return m;
}

export function parseImport(input: string, format: "csv" | "json", now = new Date()): ImportResult {
  const text = input.replace(/^﻿/, "");
  let recs: Record<string, string>[] = [];
  let firstLine = 2;
  try {
    if (format === "json") {
      firstLine = 1;
      const j: unknown = JSON.parse(text);
      if (!Array.isArray(j)) throw new Error("JSON harus berupa array objek, satu objek per film atau episode.");
      recs = j.map((o) => {
        const r: Record<string, string> = {};
        if (o && typeof o === "object") {
          for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
            r[normKey(k)] = Array.isArray(v) ? v.join(", ") : v == null ? "" : String(v).trim();
          }
        }
        return r;
      });
    } else {
      const rows = parseCsv(text, detectDelimiter(text));
      if (!rows.length) throw new Error("Berkas kosong.");
      const header = rows.shift()!.map(normKey);
      const missing = IMPORT_COLUMNS.filter((c) => c.required && !header.includes(c.key)).map((c) => c.label);
      if (missing.length) return { error: `Kolom wajib tidak ditemukan: ${missing.join(", ")}.` };
      if (!header.includes("url_video_480") && !header.includes("url_video_720")) return { error: "Kolom wajib tidak ditemukan: URL video 480 atau URL video 720 (minimal salah satu)." };
      recs = rows.map((r) => {
        const o: Record<string, string> = {};
        header.forEach((k, i) => { o[k] = (r[i] ?? "").trim(); });
        return o;
      });
    }
  } catch (e) {
    return { error: `Berkas tidak dapat dibaca: ${(e as Error).message}` };
  }
  if (!recs.length) return { error: "Tidak ada baris data di berkas." };
  if (recs.length > MAX_IMPORT_ROWS) return { error: `Terlalu banyak baris (${recs.length}). Maksimal ${MAX_IMPORT_ROWS} baris per berkas, bagi menjadi beberapa berkas.` };

  const maxYear = now.getFullYear() + 1;
  const cm = categoryMap();
  const rejected: Rejected[] = [];
  const titles = new Map<string, TitlePlan & { renamedFrom: string; fallback: boolean; multi: string; badPoster: boolean; badDate: string; yearNote: string; filmInSeries: boolean; epIgnored: boolean; seasonEp: boolean; rawJudul: string; rawTahun: string; oneUrl: number; seen: Set<number> }>();
  const seenRow = new Map<string, number>();

  const SUFFIX = /\s*[-(]?\s*(end|ended|full|final|finale|tamat|selesai)\s*\)?\s*$/i;
  const wholeEps = new Set<string>();
  const partsSkipped = new Map<string, number>();
  for (const o of recs) {
    const m = /^(\d+)$/.exec((o.episode ?? "").trim().replace(SUFFIX, ""));
    if (m) wholeEps.add(`${(o.judul ?? "").trim()}|${String(o.tahun ?? "").trim()}|${+m[1]}`.toLowerCase());
  }
  recs.forEach((o, i) => {
    const line = i + firstLine;
    const errs: string[] = [];
    const judul = (o.judul ?? "").trim();
    const kat = cleanKategori(String(o.kategori ?? ""));
    const tokens = kat.tokens;
    const matches = tokens.filter((x) => cm.has(x.toLowerCase()));
    const category: Category = matches.length ? cm.get(matches[0].toLowerCase())! : "Lainnya";
    // Tahun longgar: "2016", "2016.0", "2016-2017", "(2016)". Bila kosong/tidak terbaca, ambil dari
    // tanggal rilis atau token 4 digit di kategori; bila tetap tidak ada, pakai tahun ini dan beri peringatan.
    const yr = (v: string | undefined) => {
      const m = /(?:^|\D)(\d{4})(?:\D|$)/.exec(String(v ?? ""));
      const y = m ? +m[1] : NaN;
      return y >= 1900 && y <= maxYear ? y : null;
    };
    const fromTahun = yr(o.tahun);
    const yearNote = fromTahun ? "" : (o.tahun ?? "").trim() ? `Tahun "${String(o.tahun).slice(0, 20)}" tidak terbaca` : "Tahun kosong";
    const guessed = fromTahun ?? yr(o.tanggal_rilis) ?? String(o.kategori ?? "").split(/[|;]/).map((x) => x.trim()).filter((x) => /^\d{4}$/.test(x)).map(yr).find((y) => y) ?? null;
    const year = guessed ?? now.getFullYear();
    // Kategori Film selalu film: nomor episode yang terisi diabaikan (diberi peringatan).
    const rawEp = (o.episode ?? "").trim();
    const isFilmCat = /^Film /.test(category);
    // Penanda akhir ("3 end", "12 End", "1 full", "final", "tamat") dibuang: nomornya saja yang dipakai.
    const rawClean = rawEp.replace(SUFFIX, "");
    // Format "musim-episode" ("1-1", "1-12", "1x3") dibaca sebagai nomor episode saja (angka terakhir).
    // Bila judul yang sama punya versi utuh episodenya ("1 full" atau "1"), bagian "1-1", "1-2" dilewati.
    const sx = /^(\d+)\s*[-–x×:]\s*(\d+)$/i.exec(rawClean);
    const jk = `${judul}|${String(o.tahun ?? "").trim()}`.toLowerCase();
    if (sx && !/^Film /.test(category) && wholeEps.has(`${jk}|${+sx[1]}`)) {
      partsSkipped.set(jk, (partsSkipped.get(jk) ?? 0) + 1);
      return;
    }
    const ep = isFilmCat ? "" : sx ? sx[2] : rawClean;

    if (!judul) errs.push("Judul kosong");
    if (ep !== "" && !(/^\d+$/.test(ep) && parseInt(ep, 10) >= 1)) errs.push(`Episode harus angka bulat mulai 1 (terbaca: "${ep.slice(0, 20)}")`);
    // Cukup satu URL: kolom yang kosong diisi dari kolom lainnya (480 dan 720 memakai berkas yang sama).
    let u4 = (o.url_video_480 ?? "").trim(), u7 = (o.url_video_720 ?? "").trim();
    const oneUrl = !u4 !== !u7;
    if (!u4 && !u7) errs.push("URL video kosong (isi minimal salah satu: 480 atau 720)");
    else {
      if (!u4) u4 = u7;
      if (!u7) u7 = u4;
    }
    for (const [u, q] of [[u4, "480"], [u7, "720"]] as const) {
      if (!u) continue; // kosong keduanya sudah dilaporkan di atas
      if (!HTTP.test(u)) errs.push(`URL video ${q} harus diawali http:// atau https://`);
      else if (/\s/.test(u) || !MP4.test(u)) errs.push(`URL video ${q} bukan berkas .mp4`);
    }

    // Judul "Drama Korea Voice (2017)" disimpan sebagai "Voice" agar tidak menjadi halaman ganda (audit SEO).
    const title = judul ? cleanTitle(judul, year) : judul;
    const key = `${title}|${year}|${category}`.toLowerCase();
    const type: "film" | "series" = ep === "" ? "film" : "series";
    const existing = titles.get(key);
    if (existing && existing.type !== type && !errs.length) errs.push("Baris film dan baris episode bercampur untuk judul yang sama");
    const rowKey = `${key}|${ep}`;
    if (!errs.length) {
      const prev = seenRow.get(rowKey);
      if (prev) errs.push(`Duplikat dengan baris ${prev} (judul, tahun, kategori, episode sama)`);
      else seenRow.set(rowKey, line);
    }
    if (errs.length) { rejected.push({ line, title: judul || "(tanpa judul)", message: errs.join("; ") }); return; }

    const t = existing ?? {
      title, year, category, type, director: null, cast: [], overview: null, posterUrl: null, releaseDate: null,
      tags: [], episodes: [], rows: 0, warnings: [], renamedFrom: title !== judul ? judul : "", fallback: false, multi: "", badPoster: false, badDate: "", yearNote: "", filmInSeries: false, epIgnored: false, seasonEp: false, rawJudul: judul, rawTahun: String(o.tahun ?? "").trim(), oneUrl: 0, seen: new Set<number>(),
    };
    if (!existing) titles.set(key, t);
    if (yearNote && !t.yearNote) t.yearNote = guessed ? `${yearNote}, dipakai ${year} dari tanggal rilis/kategori` : `${yearNote}, sementara diisi ${year}. Perbaiki di Katalog`;
    for (const x of tokens) {
      if (!cm.has(x.toLowerCase()) && !/^\d{4}$/.test(x) && !t.tags.includes(x)) t.tags.push(x);
    }
    if (!matches.length) t.fallback = true;
    // Baris tanpa episode di kategori serial (Drama/Variety/Running Man/18+) tetap masuk sebagai film.
    if (ep === "" && /^(Drama |Variety|Running Man|18\+)/.test(category)) t.filmInSeries = true;
    if (isFilmCat && rawEp) t.epIgnored = true;
    if (sx && !isFilmCat) t.seasonEp = true;
    if (oneUrl) t.oneUrl++;
    if (matches.length > 1) t.multi = matches.join(", ");
    t.rows++;
    t.episodes.push({ number: ep === "" ? 0 : parseInt(ep, 10), url480: u4, url720: u7 });
    if (!t.overview && o.sinopsis) t.overview = o.sinopsis;
    if (!t.director && o.sutradara) t.director = cleanDirector(o.sutradara);
    if (!o.tanggal_rilis && kat.releaseDate && !t.releaseDate) t.releaseDate = kat.releaseDate;
    if (!t.cast.length && o.pemeran) t.cast = splitCast(o.pemeran);
    if (o.url_poster) {
      if (HTTP.test(o.url_poster)) { if (!t.posterUrl) t.posterUrl = o.url_poster; } else t.badPoster = true;
    }
    if (o.tanggal_rilis) {
      const d = parseReleaseDate(o.tanggal_rilis, now);
      if (!d) t.badDate ||= o.tanggal_rilis.slice(0, 30);
      else if (!t.releaseDate || d > t.releaseDate) t.releaseDate = d;
    }
  });

  const list: TitlePlan[] = [...titles.values()].map((t) => {
    const w: string[] = [];
    if (t.renamedFrom) w.push(`Judul dirapikan: "${t.renamedFrom}" menjadi "${t.title}"`);
    if (!t.overview) w.push("Sinopsis kosong");
    else if (looksCut(t.overview)) w.push("Sinopsis tampak terpotong (tidak diakhiri tanda baca). Lengkapi di Katalog agar deskripsi di Google utuh");
    if (!t.posterUrl) w.push(t.badPoster ? "URL poster tidak valid (harus http:// atau https://)" : "Poster kosong");
    if (!t.cast.length) w.push("Pemeran kosong");
    if (t.fallback) w.push("Kategori tidak dikenal, dimasukkan ke Lainnya");
    if (t.multi) w.push(`Beberapa kategori utama (${t.multi}), dipakai yang pertama`);
    if (t.yearNote) w.push(t.yearNote);
    if (t.oneUrl) w.push(t.type === "film" ? "Hanya satu URL video, dipakai untuk 480 dan 720" : `${t.oneUrl} episode hanya punya satu URL video, dipakai untuk 480 dan 720`);
    const sk = partsSkipped.get(`${t.rawJudul}|${t.rawTahun}`.toLowerCase());
    if (sk) w.push(`${sk} baris bagian episode (mis. 1-1, 1-2) dilewati karena episode utuhnya sudah ada`);
    if (t.seasonEp) w.push('Episode berformat "musim-episode" (mis. 1-3), dipakai angka terakhir sebagai nomor episode');
    if (t.epIgnored) w.push("Kolom Episode diisi di kategori film, diabaikan (dimasukkan sebagai film)");
    if (t.filmInSeries) w.push(`Tanpa episode, dimasukkan sebagai film di kategori ${t.category}`);
    if (t.badDate) w.push(`Tanggal rilis tidak valid (${t.badDate}), diabaikan. Pakai format YYYY-MM-DD`);
    if (t.type === "series") {
      t.episodes.sort((a, b) => a.number - b.number);
      const max = t.episodes[t.episodes.length - 1].number;
      const have = new Set(t.episodes.map((e) => e.number));
      const gaps: number[] = [];
      for (let n = 1; n <= max; n++) if (!have.has(n)) gaps.push(n);
      if (gaps.length) w.push(`Nomor episode tidak berurutan, belum ada: ${gaps.slice(0, 8).join(", ")}${gaps.length > 8 ? " ..." : ""}`);
    }
    return {
      title: t.title, year: t.year, category: t.category, type: t.type, director: t.director, cast: t.cast,
      overview: t.overview, posterUrl: t.posterUrl, releaseDate: t.releaseDate, tags: t.tags, episodes: t.episodes, rows: t.rows, warnings: w,
    };
  });
  return { rowsRead: recs.length, titles: list, rejected };
}

export const COUNTRY_BY_CATEGORY: Partial<Record<Category, string>> = {
  "Drama Korea": "Korea Selatan", "Film Korea": "Korea Selatan",
  "Drama China": "China", "Film China": "China",
  "Drama Jepang": "Jepang", "Film Jepang": "Jepang",
  "Drama Thailand": "Thailand", "Film Thailand": "Thailand",
  "Running Man": "Korea Selatan",
};

/* Templat dan contoh untuk diunduh admin */
export const SAMPLE_ROWS: Record<string, string>[] = [
  { judul: "Cahaya di Ujung Jalan", tahun: "2026", kategori: "2026|Drama Korea|Romance", sutradara: "Kim Do-yoon", pemeran: "Han Seo-jin, Lee Min-ho", sinopsis: "Seorang guru kembali ke kampung halaman dan menemukan rahasia lama keluarganya.", episode: "1", url_video_480: "http://video.example.test/cdj-1-480.mp4", url_video_720: "http://video.example.test/cdj-1-720.mp4", url_poster: "https://img.example.test/cdj.jpg", tanggal_rilis: "2026-11-28" },
  { judul: "Cahaya di Ujung Jalan", tahun: "2026", kategori: "2026|Drama Korea|Romance", episode: "2", url_video_480: "http://video.example.test/cdj-2-480.mp4", url_video_720: "http://video.example.test/cdj-2-720.mp4" },
  { judul: "Hujan di Bulan Juni", tahun: "2025", kategori: "Film Korea", sutradara: "Park Seo-hyun", pemeran: "Choi Yuna, Jung Hae-won", sinopsis: "Dua sahabat lama bertemu kembali di stasiun saat hujan pertama.", url_video_480: "http://video.example.test/hbj-480.mp4", url_video_720: "http://video.example.test/hbj-720.mp4", url_poster: "https://img.example.test/hbj.jpg", tanggal_rilis: "2025-06-12" },
  { judul: "Running Man", tahun: "2010", kategori: "Running Man|Variety|Comedy", pemeran: "Yoo Jae-suk, Ji Suk-jin, Kim Jong-kook, Haha", sinopsis: "Para anggota tetap dan bintang tamu menjalankan misi dan permainan di berbagai lokasi untuk meraih kemenangan.", episode: "1", url_video_480: "http://video.example.test/rm-1-480.mp4", url_video_720: "http://video.example.test/rm-1-720.mp4", url_poster: "https://img.example.test/rm.jpg", tanggal_rilis: "2010-07-11" },
  { judul: "Running Man", tahun: "2010", kategori: "Running Man|Variety|Comedy", episode: "2", url_video_480: "http://video.example.test/rm-2-480.mp4", url_video_720: "http://video.example.test/rm-2-720.mp4", tanggal_rilis: "2010-07-18" },
];

export function toCsv(rows: Record<string, string>[], delim = ","): string {
  const q = (v: string) => (/["\n]/.test(v) || v.includes(delim) ? `"${v.replace(/"/g, '""')}"` : v);
  const head = IMPORT_COLUMNS.map((c) => c.label).join(delim);
  return [head, ...rows.map((r) => IMPORT_COLUMNS.map((c) => q(r[c.key] ?? "")).join(delim))].join("\r\n") + "\r\n";
}

export function toJson(rows: Record<string, string>[]): string {
  return JSON.stringify(rows.map((r) => {
    const o: Record<string, unknown> = {};
    for (const c of IMPORT_COLUMNS) {
      const v = r[c.key];
      if (v === undefined || v === "") continue;
      o[c.key] = c.key === "tahun" || c.key === "episode" ? Number(v) : c.key === "pemeran" ? v.split(",").map((x) => x.trim()) : v;
    }
    return o;
  }), null, 2);
}
