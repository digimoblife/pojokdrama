import type { Metadata } from "next";
import { getTitle, posterSrc } from "./titles";
import { fillPattern, getSeo, metaDescription } from "./seo";

/** Metadata artikel (satu judul = satu artikel): judul dari pola admin, deskripsi dari sinopsis. */
export async function titleMetadata(type: "film" | "series", slug: string): Promise<Metadata> {
  const d = await getTitle(type, slug);
  if (!d) return {};
  const t = d.title, seo = await getSeo();
  const vars = { title: t.title, year: t.year, category: t.category, type: t.type };
  const title = fillPattern(seo["seo.title_pattern"], vars);
  const description = metaDescription(t.overview, fillPattern(seo["seo.desc_pattern"], vars));
  const url = `/${type}/${t.slug}`;
  const img = posterSrc(t.posterPath);
  return {
    title, description,
    alternates: { canonical: url },
    openGraph: {
      title, description, url, type: type === "film" ? "video.movie" : "video.tv_show",
      ...(img ? { images: [{ url: img, width: 400, height: 600, alt: `Poster ${t.title}` }] } : {}),
    },
    twitter: { card: img ? "summary_large_image" : "summary", title, description },
  };
}
