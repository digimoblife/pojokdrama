/* Perapi CSV untuk impor katalog. Murni (tanpa database, tanpa import server) supaya aman dipakai di browser dan mudah diuji.
   Menyamakan kolom dengan templat impor dan mengubah format URL video 480/720.
   Contoh: https://hls.drakor.cc/bogor/www/vod2/sb3.drakor.cc/480p/xxx.mp4/mono.m3u8 -> http://sb3.drakor.cc/480p/xxx.mp4 */

export const CLEAN_HEADERS = [
  "Judul", "Tahun", "Kategori", "Sutradara", "Pemeran", "Sinopsis", "Episode",
  "URL video 480", "URL video 720", "URL poster", "Tanggal rilis",
] as const;
const I480 = 7, I720 = 8;

export function parseCsvText(input: string): string[][] {
  const text = input.replace(/^﻿/, "");
  const first = text.split(/\r?\n/, 1)[0] ?? "";
  let q = false, c = 0, s = 0, t = 0;
  for (const ch of first) {
    if (ch === '"') q = !q;
    else if (!q) { if (ch === ",") c++; else if (ch === ";") s++; else if (ch === "\t") t++; }
  }
  const delim = t > c && t > s ? "\t" : s > c ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cur = "";
  q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cur); cur = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cur); rows.push(row); row = []; cur = "";
    } else cur += ch;
  }
  if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

export function toCsvText(rows: string[][]): string {
  const esc = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return rows.map((r) => r.map(esc).join(",")).join("\r\n") + "\r\n";
}

const URL_RE = /https?:\/\/[^\s,;|"'<>]+/gi;
const CORE_RE = /([a-z0-9-]+(?:\.[a-z0-9-]+)+)\/((?:\d{3,4}p|files)\/[^/?#\s]+?\.mp4)/i;
const M3U8_RE = /^https?:\/\/(.+?\.mp4)\/[^/?#\s]+\.m3u8$/i;

export type Converted = { url: string; ok: boolean; fallback?: boolean };

export function convertUrl(u: string): Converted {
  const m = CORE_RE.exec(u);
  if (m) return { url: `http://${m[1]}/${m[2]}`, ok: true };
  const f = M3U8_RE.exec(u);
  if (f) return { url: `http://${f[1]}`, ok: true, fallback: true };
  return { url: u, ok: false };
}

const resolutionOf = (u: string) => /\/(\d{3,4})p\//i.exec(u)?.[1] ?? null;

/** Ambil semua URL dari sel 480 dan 720, ubah formatnya, dan tentukan kolom tujuan.
    URL yang sama di kedua kolom dihitung satu; bila hanya ada satu URL, hanya satu kolom yang diisi. */
export function processVideoCells(c480: string, c720: string) {
  const found: { raw: string; col: "480" | "720" }[] = [];
  for (const [cell, col] of [[c480, "480"], [c720, "720"]] as const) {
    for (const u of String(cell ?? "").match(URL_RE) ?? []) found.push({ raw: u, col });
  }
  const out = { "480": "", "720": "" };
  const warn: string[] = [];
  const seen = new Set<string>();
  const items: { r: Converted; col: "480" | "720" }[] = [];
  for (const f of found) {
    const r = convertUrl(f.raw);
    if (seen.has(r.url)) continue;
    seen.add(r.url);
    if (!r.ok) warn.push(`Format tidak dikenali, dibiarkan: ${f.raw}`);
    else if (r.fallback) warn.push(`Pola lain, hanya /mono.m3u8 dibuang: ${f.raw}`);
    items.push({ r, col: f.col });
  }
  for (const { r, col } of items) {
    const res = resolutionOf(r.url);
    // 480p -> kolom 480; 720p atau /files/ (kualitas asli) -> kolom 720; selain itu tetap di kolom asal.
    const target: "480" | "720" = res === "480" ? "480" : res === "720" || /\/files\//.test(r.url) ? "720" : col;
    if (!out[target]) out[target] = r.url;
    else warn.push(`URL ganda untuk ${target}p, diabaikan: ${r.url}`);
  }
  return { v480: out["480"], v720: out["720"], warn };
}

export type CleanResult = {
  header: string[];
  rows: string[][];
  notes: { line: number; msg: string }[];
  missing: string[];
  extra: string[];
};

export function cleanRows(rows: string[][]): CleanResult {
  const header = [...CLEAN_HEADERS] as string[];
  if (!rows.length) return { header, rows: [], notes: [], missing: [], extra: [] };
  const norm = (h: string) => h.trim().toLowerCase().replace(/[_\s]+/g, " ");
  const src = rows[0].map(norm);
  const idx = header.map((h) => src.indexOf(norm(h)));
  const extra = rows[0].filter((h, i) => h.trim() && !idx.includes(i));
  const out: string[][] = [];
  const notes: { line: number; msg: string }[] = [];
  rows.slice(1).forEach((r, n) => {
    if (r.every((c) => !c.trim())) return;
    const row = header.map((_, i) => (idx[i] >= 0 ? r[idx[i]] ?? "" : "").replace(/[ \t]+/g, " ").trim());
    row[2] = row[2].split(/[|;]/).map((x) => x.trim()).filter(Boolean).join("|"); // pemisah kategori baku: |
    if (row[4].includes(";")) row[4] = row[4].split(";").map((x) => x.trim()).filter(Boolean).join(", "); // pemeran: pisah dengan koma
    const v = processVideoCells(row[I480], row[I720]);
    row[I480] = v.v480; row[I720] = v.v720;
    for (const msg of v.warn) notes.push({ line: n + 2, msg });
    out.push(row);
  });
  return { header, rows: out, notes, missing: header.filter((_, i) => idx[i] < 0), extra };
}
