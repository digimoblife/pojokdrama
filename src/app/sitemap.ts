import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/config";
import { LEGAL_ORDER } from "@/lib/legal";
import { allPublishedForSitemap, categoryCounts } from "@/lib/titles";
import { CATEGORIES } from "@/db/schema";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [rows, counts] = await Promise.all([allPublishedForSitemap(), categoryCounts()]);
  return [
    { url: SITE_URL, changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/katalog`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/harga`, changeFrequency: "monthly", priority: 0.5 },
    ...LEGAL_ORDER.map((k) => ({ url: `${SITE_URL}/info/${k}`, changeFrequency: "yearly" as const, priority: 0.2 })),
    ...CATEGORIES.filter((c) => counts[c]).map((c) => ({ url: `${SITE_URL}/katalog?kategori=${encodeURIComponent(c)}`, changeFrequency: "daily" as const, priority: 0.6 })),
    ...rows.map((r) => ({
      url: `${SITE_URL}/${r.type}/${r.slug}`, lastModified: r.at, changeFrequency: "weekly" as const, priority: 0.7,
      ...(r.poster ? { images: [`${SITE_URL}/poster/${r.poster}`] } : {}),
    })),
  ];
}
