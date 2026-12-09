import { cache } from "react";
import { like } from "drizzle-orm";
import { db, schema } from "@/db";
import { SITE_NAME } from "./config";
import { categoryLabel } from "./seo-text";

/* Pengaturan SEO yang diubah dari admin (tabel settings, kunci "seo.*"). */
export const SEO_DEFAULTS = {
  // "drakor" dan "drama China" mengikuti kueri terbanyak di docs/keyword-research.md.
  "seo.home_title": `${SITE_NAME}: Nonton Drakor, Drama China dan Film Sub Indo`,
  "seo.home_description": "Nonton drakor, drama China, film Asia, variety show, dan Running Man sub indo di PojokDrama. Ongoing dan tamat, lengkap dengan sinopsis dan daftar episode.",
  /** Pola judul artikel. Variabel: {judul} {tahun} {kategori} {jenis} {label}.
      {label} = label kategori singkat ("Drakor", "Drama China"); dilepas otomatis bila title terlalu panjang. */
  "seo.title_pattern": "Nonton {label} {judul} ({tahun}) Sub Indo",
  /** Deskripsi artikel bila sinopsis kosong. Variabel sama dengan pola judul. */
  "seo.desc_pattern": "Nonton {judul} ({tahun}) sub indo di PojokDrama. Simak sinopsis, pemeran, dan detail {kategori} ini sebelum menonton.",
  /** Google Analytics 4, format G-XXXXXXX. Kosong = tidak dipasang. */
  "seo.ga4_id": "",
  /** Kode verifikasi Google Search Console (isi atribut content meta google-site-verification). */
  "seo.google_verification": "",
  /** Kode verifikasi Bing Webmaster Tools (meta msvalidate.01). */
  "seo.bing_verification": "",
} as const;
export type SeoKey = keyof typeof SEO_DEFAULTS;
export type Seo = Record<SeoKey, string>;

export const getSeo = cache(async (): Promise<Seo> => {
  const out = { ...SEO_DEFAULTS } as Seo;
  const rows = await db.select().from(schema.settings).where(like(schema.settings.key, "seo.%"));
  for (const r of rows) if (r.key in out && typeof r.value === "string") out[r.key as SeoKey] = r.value;
  return out;
});

export async function setSeo(key: SeoKey, value: string) {
  await db.insert(schema.settings).values({ key, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
}

type T = { title: string; year: number; category: string; type: "film" | "series" };
export function fillPattern(pattern: string, t: T, label = categoryLabel(t.category)) {
  return pattern
    .replaceAll("{label}", label).replaceAll("{judul}", t.title).replaceAll("{tahun}", String(t.year))
    .replaceAll("{kategori}", t.category).replaceAll("{jenis}", t.type === "film" ? "Film" : "Serial")
    .replace(/\s+/g, " ").trim();
}

export { categoryLabel, cleanSynopsis, clip, descLead, looksCut, metaDescription, tidyOverview, titleDescription, titleTag } from "./seo-text";

/** Ambil isi content dari tag meta yang ditempel utuh, atau pakai teksnya apa adanya. */
export function verificationCode(input: string) {
  const s = input.trim();
  const m = /content\s*=\s*["']([^"']+)["']/i.exec(s);
  return (m ? m[1] : s).trim();
}

export const GA4_RE = /^G-[A-Z0-9]{4,16}$/;
export const VERIFY_RE = /^[A-Za-z0-9_\-.:=+/]{6,120}$/;

/** JSON aman di dalam <script type="application/ld+json">. */
export const ldJson = (o: unknown) => JSON.stringify(o).replace(/</g, "\\u003c");
