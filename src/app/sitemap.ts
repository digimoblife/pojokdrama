import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/config";
import { LEGAL_ORDER } from "@/lib/legal";
import { allPublishedForSitemap, categoryCounts } from "@/lib/titles";
import { CATEGORIES } from "@/db/schema";

export const revalidate = 3600;

/* Tanpa priority dan changefreq (diabaikan Google). lastmod hanya untuk halaman judul, dari perubahan isi
   sebenarnya (terbit atau episode baru), bukan waktu build. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [rows, counts] = await Promise.all([allPublishedForSitemap(), categoryCounts()]);
  return [
    { url: SITE_URL },
    { url: `${SITE_URL}/katalog` },
    { url: `${SITE_URL}/harga` },
    ...LEGAL_ORDER.map((k) => ({ url: `${SITE_URL}/info/${k}` })),
    ...CATEGORIES.filter((c) => counts[c]).map((c) => ({ url: `${SITE_URL}/katalog?kategori=${encodeURIComponent(c)}` })),
    ...rows.map((r) => ({
      url: `${SITE_URL}/${r.type}/${r.slug}`, lastModified: r.at,
      ...(r.poster ? { images: [`${SITE_URL}/poster/${r.poster}`] } : {}),
    })),
  ];
}
