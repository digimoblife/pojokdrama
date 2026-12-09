import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HubPage } from "@/components/HubPage";
import { GENRES, HUB_MIN, genreBySlug, genreCopy, hubLinks, pageOf, pagedHref } from "@/lib/hubs";
import { hubBreakdown, hubCounts, listTitles } from "@/lib/titles";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ page?: string }> };

// Hanya genre di GENRES; slug lain 404 sungguhan dari router (bukan soft 404 di dalam streaming).
export function generateStaticParams() { return GENRES.map((g) => ({ slug: g.slug })); }
export const dynamicParams = false;

async function load(slug: string, rawPage?: string) {
  const g = genreBySlug(slug);
  if (!g) notFound();
  const page = pageOf(rawPage);
  const [list, b, counts] = await Promise.all([listTitles({ anyTags: g.tags, page }), hubBreakdown({ anyTags: g.tags }), hubCounts()]);
  return { g, page, list, counts, copy: genreCopy(g, list.total, b) };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ slug }, { page: p }] = await Promise.all([params, searchParams]);
  const { g, page, list, copy } = await load(slug, p);
  const thin = list.total < HUB_MIN;
  return {
    title: copy.title + (page > 1 ? ` - Halaman ${page}` : ""),
    description: copy.description + (page > 1 ? ` Halaman ${page}.` : ""),
    alternates: { canonical: pagedHref(`/genre/${g.slug}`, page) },
    ...(thin ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function GenrePage({ params, searchParams }: Props) {
  const [{ slug }, { page: p }] = await Promise.all([params, searchParams]);
  const { g, page, list, counts, copy } = await load(slug, p);
  if (page > list.pages) notFound();
  const base = `/genre/${g.slug}`;
  return <HubPage copy={copy} crumb={[{ href: "/genre", label: "Genre" }, { href: base, label: g.name }]} items={list.items} page={page} pages={list.pages}
    href={(n) => pagedHref(base, n)} related={hubLinks(counts, base)} />;
}
