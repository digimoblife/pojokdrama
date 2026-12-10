import type { Metadata } from "next";
import { getTitle, posterSrc } from "./titles";
import { categoryLabel, fillPattern, getSeo, titleDescription, titleTag } from "./seo";

/** Metadata artikel (satu judul = satu artikel): judul dari pola admin, deskripsi dari sinopsis. */
export async function titleMetadata(type: "film" | "series", slug: string): Promise<Metadata> {
  const d = await getTitle(type, slug);
  if (!d) return {};
  const t = d.title;
  // Halaman 18+ tidak diindeks dan tidak membawa sinopsis atau poster ke pratinjau tautan.
  if (t.category === "18+") return { title: t.title, robots: { index: false, follow: false } };
  const seo = await getSeo();
  const vars = { title: t.title, year: t.year, category: t.category, type: t.type };
  const title = titleTag(seo["seo.title_pattern"], (p, label) => fillPattern(p, vars, label), categoryLabel(t.category));
  const description = titleDescription({ ...vars, seriesState: t.seriesState, totalEpisodes: t.totalEpisodes, episodeCount: d.episodes.length, runtimeMinutes: t.runtimeMinutes },
    t.overview, fillPattern(seo["seo.desc_pattern"], vars));
  const url = `/${type}/${t.slug}`;
  const img = posterSrc(t.posterPath);
  return {
    title, description,
    alternates: { canonical: url },
    openGraph: {
      title, description, url, type: type === "film" ? "video.movie" : "video.tv_show",
      // Tanpa poster: gambar share bawaan dari app/opengraph-image.tsx (openGraph halaman ini menimpa warisan layout).
      images: [img ? { url: img, width: 400, height: 600, alt: `Poster ${t.title}` } : { url: "/opengraph-image", width: 1200, height: 630, alt: "PojokDrama" }],
    },
    twitter: { card: "summary_large_image", title, description },
  };
}
