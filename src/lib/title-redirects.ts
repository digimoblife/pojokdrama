import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";

/* Keputusan proxy untuk /series/{slug} dan /film/{slug}, diambil SEBELUM halaman dirender.
   Halaman situs memakai loading.tsx (streaming), jadi status sudah terkunci 200 begitu render mulai:
   notFound() di halaman hanya menghasilkan "soft 404" (200 + noindex), dan redirect() menjadi meta refresh.
   Di sini slug lama dibalas 301 dan slug yang tidak ada dibalas 404 asli.

   Slug yang tayang dan daftar pengalihan disimpan di memori dan dimuat ulang tiap 5 menit, jadi kunjungan
   biasa tidak menambah query. Slug yang tidak dikenal dicek langsung ke database (judul yang baru terbit
   tidak boleh terkena 404 sampai cache diperbarui). */
const TTL = 5 * 60_000;
type Snapshot = { at: number; live: Map<string, "film" | "series">; moved: Map<string, string> };
let cache: Snapshot | null = null;
let loading: Promise<Snapshot> | null = null;

async function load(): Promise<Snapshot> {
  const { titleRedirects: r, titles: t } = schema;
  const [live, moved] = await Promise.all([
    db.select({ slug: t.slug, type: t.type }).from(t).where(eq(t.status, "published")),
    db.select({ from: r.slug, type: t.type, slug: t.slug }).from(r).innerJoin(t, eq(r.titleId, t.id)).where(eq(t.status, "published")),
  ]);
  const snap: Snapshot = {
    at: Date.now(),
    live: new Map(live.map((x) => [x.slug, x.type])),
    moved: new Map(moved.filter((x) => x.from !== x.slug).map((x) => [x.from, `/${x.type}/${x.slug}`])),
  };
  cache = snap;
  return snap;
}

async function snapshot(): Promise<Snapshot | null> {
  if (cache && Date.now() - cache.at <= TTL) return cache;
  loading ??= load().finally(() => { loading = null; });
  try { return await loading; } catch { return cache; }
}

export type TitleRoute = { kind: "ok" } | { kind: "redirect"; to: string } | { kind: "missing" };

/** Tentukan nasib permintaan /{type}/{slug}. Gagal baca database = "ok" (halaman menangani sendiri). */
export async function resolveTitleRoute(type: "film" | "series", slug: string): Promise<TitleRoute> {
  const snap = await snapshot();
  if (!snap) return { kind: "ok" };
  const known = snap.live.get(slug);
  if (known === type) return { kind: "ok" };
  if (known) return { kind: "redirect", to: `/${known}/${slug}` };
  const to = snap.moved.get(slug);
  if (to) return { kind: "redirect", to };
  // Tidak ada di cache: mungkin baru terbit. Cek langsung, lalu simpan agar permintaan berikutnya cepat.
  try {
    const { titles: t } = schema;
    const [row] = await db.select({ type: t.type, status: t.status }).from(t).where(eq(t.slug, slug)).limit(1);
    if (row?.status === "published") {
      snap.live.set(slug, row.type);
      return row.type === type ? { kind: "ok" } : { kind: "redirect", to: `/${row.type}/${slug}` };
    }
    return { kind: "missing" };
  } catch {
    return { kind: "ok" };
  }
}
