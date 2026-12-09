import "server-only";
import { createHash } from "node:crypto";
import { mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { assertPublic } from "./netguard";
import { internalKey } from "./secrets";
import path from "node:path";
import sharp from "sharp";
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import { db, schema } from "@/db";

/* Poster (PRD 6.2): URL dari berkas impor diunduh sekali, diubah ke WebP, dan disimpan di server kita.
   Situs tidak pernah hotlink ke server lain. Antrean = judul dengan poster_source_url dan poster_checked_at kosong. */

const t = schema.titles;
const MAX_BYTES = 10 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const W = 400, H = 600;

export const posterDir = () => process.env.POSTER_DIR || path.join(process.cwd(), "storage", "posters");
export const POSTER_FILE = /^\d+-[a-f0-9]{12}\.webp$/;

/** Unduh gambar dengan batas ukuran, waktu, dan pengalihan (tiap lompatan diperiksa ulang). */
async function download(raw: string): Promise<Buffer> {
  let url = new URL(raw);
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  for (let hop = 0; hop < 4; hop++) {
    await assertPublic(url);
    const res = await fetch(url, { redirect: "manual", signal, headers: { accept: "image/*", "user-agent": "PojokDramaBot/1.0" } });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url);
      await res.body?.cancel();
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const type = res.headers.get("content-type") ?? "";
    if (type && !type.startsWith("image/") && !type.startsWith("application/octet-stream")) throw new Error(`Bukan gambar (${type.split(";")[0]})`);
    if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) throw new Error("Gambar lebih dari 10 MB");
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const c of res.body as unknown as AsyncIterable<Uint8Array>) {
      size += c.byteLength;
      if (size > MAX_BYTES) throw new Error("Gambar lebih dari 10 MB");
      chunks.push(c);
    }
    return Buffer.concat(chunks);
  }
  throw new Error("Terlalu banyak pengalihan");
}

/** Unduh, ubah ke WebP 2:3, simpan. Mengembalikan nama berkas. */
export async function fetchPoster(titleId: number, sourceUrl: string): Promise<string> {
  const buf = await download(sourceUrl);
  const out = await sharp(buf, { limitInputPixels: 40_000_000, failOn: "error" })
    .rotate()
    .resize(W, H, { fit: "cover", withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer()
    .catch(() => { throw new Error("Berkas bukan gambar yang valid"); });
  const name = `${titleId}-${createHash("sha256").update(out).digest("hex").slice(0, 12)}.webp`;
  const dir = posterDir();
  await mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `.${name}.tmp`);
  await writeFile(tmp, out);
  await rename(tmp, path.join(dir, name));
  return name;
}

/** Proses satu judul dan catat hasilnya. Poster lama dihapus bila berkasnya berganti. */
export async function processTitlePoster(id: number): Promise<{ ok: boolean; error?: string }> {
  const [row] = await db.select({ src: t.posterSourceUrl, old: t.posterPath }).from(t).where(eq(t.id, id)).limit(1);
  if (!row?.src) return { ok: false, error: "URL poster kosong" };
  try {
    const name = await fetchPoster(id, row.src);
    await db.update(t).set({ posterPath: name, posterError: null, posterCheckedAt: new Date() }).where(eq(t.id, id));
    if (row.old && row.old !== name && POSTER_FILE.test(row.old)) await unlink(path.join(posterDir(), row.old)).catch(() => {});
    return { ok: true };
  } catch (e) {
    const error = (e instanceof Error ? (e.name === "TimeoutError" ? "Waktu habis" : e.message) : String(e)).slice(0, 200);
    await db.update(t).set({ posterError: error, posterCheckedAt: new Date() }).where(eq(t.id, id));
    return { ok: false, error };
  }
}

/** Minta server sendiri membuang cache halaman (beranda dan lainnya di-cache 5 menit). */
async function refreshPages() {
  // Tanpa PORT yang jelas jangan menebak: di VPS port lain dipakai aplikasi lain (kunci internal tidak boleh bocor).
  const port = process.env.PORT;
  if (!port) return console.info("[poster] PORT tidak diatur; halaman ber-cache diperbarui sendiri dalam 5 menit");
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/internal/revalidate`, {
      method: "POST", headers: { "x-internal-key": internalKey() }, signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.warn(`[poster] gagal menyegarkan cache halaman: HTTP ${res.status}`);
  } catch (e) {
    console.warn("[poster] gagal menyegarkan cache halaman (halaman diperbarui sendiri dalam 5 menit)", e instanceof Error ? e.message : e);
  }
}

const g = globalThis as unknown as { __posterRun?: Promise<number> };

/** Kerjakan seluruh antrean poster. Hanya satu putaran berjalan pada satu waktu. */
export function runPosterQueue(): Promise<number> {
  if (g.__posterRun) return g.__posterRun;
  g.__posterRun = (async () => {
    let done = 0;
    try {
      for (;;) {
        const batch = await db.select({ id: t.id }).from(t)
          .where(and(isNotNull(t.posterSourceUrl), isNull(t.posterCheckedAt))).orderBy(asc(t.id)).limit(16);
        if (!batch.length) break;
        // 4 unduhan sekaligus: cukup cepat tanpa membebani server poster.
        for (let i = 0; i < batch.length; i += 4) {
          await Promise.all(batch.slice(i, i + 4).map((b) => processTitlePoster(b.id)));
        }
        done += batch.length;
      }
      if (done) {
        console.info(`[poster] ${done} judul diproses`);
        await refreshPages();
      }
    } catch (e) {
      console.error("[poster] antrean berhenti", e);
    } finally {
      g.__posterRun = undefined;
    }
    return done;
  })();
  return g.__posterRun;
}
