import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/config";
import { LEGAL_ORDER } from "@/lib/legal";
import { allPublishedForSitemap, categoryCounts, hubCounts } from "@/lib/titles";
import { GENRES, HUB_MIN } from "@/lib/hubs";
import { CATEGORIES } from "@/db/schema";

export const revalidate = 3600;

/* Tanpa priority dan changefreq (diabaikan Google). lastmod hanya untuk halaman judul, dari perubahan isi
   sebenarnya (terbit atau episode baru), bukan waktu build. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [rows, counts, hubs] = await Promise.all([allPublishedForSitemap(), categoryCounts(), hubCounts()]);
  return [
    { url: SITE_URL },
    { url: `${SITE_URL}/katalog` },
    { url: `${SITE_URL}/harga` },
    ...LEGAL_ORDER.map((k) => ({ url: `${SITE_URL}/info/${k}` })),
    ...CATEGORIES.filter((c) => counts[c] && c !== "18+").map((c) => ({ url: `${SITE_URL}/katalog?kategori=${encodeURIComponent(c)}` })),
    // Hub: hanya yang diindeks (ongoing/tamat berisi, genre dan tahun dengan judul minimal HUB_MIN).
    ...(hubs.ongoing ? [{ url: `${SITE_URL}/ongoing` }] : []),
    ...(hubs.complete ? [{ url: `${SITE_URL}/tamat` }] : []),
    { url: `${SITE_URL}/genre` },
    ...GENRES.filter((g) => (hubs.genres[g.slug] ?? 0) >= HUB_MIN).map((g) => ({ url: `${SITE_URL}/genre/${g.slug}` })),
    ...Object.entries(hubs.years).filter(([, n]) => n >= HUB_MIN).map(([y]) => ({ url: `${SITE_URL}/tahun/${y}` })),
    ...rows.map((r) => ({
      url: `${SITE_URL}/${r.type}/${r.slug}`, lastModified: r.at,
      ...(r.poster ? { images: [`${SITE_URL}/poster/${r.poster}`] } : {}),
    })),
  ];
}
