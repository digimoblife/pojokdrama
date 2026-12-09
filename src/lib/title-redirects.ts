import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";

/* Slug lama → URL judul tujuan, untuk proxy (301 sebelum halaman dirender, supaya tidak menjadi
   meta refresh di respons streaming). Disimpan di memori dan dimuat ulang tiap 5 menit, jadi halaman
   judul tidak menambah query database per kunjungan. */
const TTL = 5 * 60_000;
let cache: { at: number; map: Map<string, string> } | null = null;
let loading: Promise<Map<string, string>> | null = null;

async function load(): Promise<Map<string, string>> {
  const { titleRedirects: r, titles: t } = schema;
  const rows = await db.select({ from: r.slug, type: t.type, slug: t.slug })
    .from(r).innerJoin(t, eq(r.titleId, t.id)).where(and(eq(t.status, "published")));
  const map = new Map<string, string>();
  for (const x of rows) if (x.from !== x.slug) map.set(x.from, `/${x.type}/${x.slug}`);
  cache = { at: Date.now(), map };
  return map;
}

/** URL tujuan untuk slug lama, atau null. Gagal baca database = tidak dialihkan (halaman tampil 404 seperti biasa). */
export async function redirectTarget(slug: string): Promise<string | null> {
  let map = cache?.map;
  if (!cache || Date.now() - cache.at > TTL) {
    loading ??= load().finally(() => { loading = null; });
    try { map = await loading; } catch { map = cache?.map; }
  }
  return map?.get(slug) ?? null;
}
