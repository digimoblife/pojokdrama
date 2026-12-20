import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HubPage } from "@/components/HubPage";
import { COUNTRY_HUBS, HUB_MIN, type CountryHub, countryHub, countryHubCopy, countryHubHref, genreBySlug, hubLinks, pageOf, pagedHref } from "@/lib/hubs";
import { hubCounts, listTitles } from "@/lib/titles";
import { categoryHref } from "@/lib/category-url";

/* Isi bersama route /drama-korea/[genre] dan /drama-china/[genre] (hub genre per negara di COUNTRY_HUBS). */

type Props = { params: Promise<{ genre: string }>; searchParams: Promise<{ page?: string }> };

async function load(base: CountryHub["base"], slug: string, rawPage?: string) {
  const h = countryHub(base, slug);
  if (!h) notFound();
  const page = pageOf(rawPage);
  const [list, counts] = await Promise.all([listTitles({ category: h.category, anyTags: h.tags, alsoTags: h.alsoTags, page }), hubCounts()]);
  return { h, page, list, counts, copy: countryHubCopy(h, list.total) };
}

export function countryHubRoute(base: CountryHub["base"]) {
  const catHref = (h: CountryHub) => categoryHref(h.category);

  // Hanya slug di COUNTRY_HUBS; slug lain 404 sungguhan dari router (route memasang dynamicParams = false).
  const generateStaticParams = () => COUNTRY_HUBS.filter((h) => h.base === base).map((h) => ({ genre: h.slug }));

  async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
    const [{ genre }, { page: p }] = await Promise.all([params, searchParams]);
    const { h, page, list, copy } = await load(base, genre, p);
    return {
      title: copy.title + (page > 1 ? ` - Halaman ${page}` : ""),
      description: copy.description + (page > 1 ? ` Halaman ${page}.` : ""),
      alternates: { canonical: pagedHref(countryHubHref(h), page) },
      ...(list.total < HUB_MIN ? { robots: { index: false, follow: true } } : {}),
    };
  }

  async function Page({ params, searchParams }: Props) {
    const [{ genre }, { page: p }] = await Promise.all([params, searchParams]);
    const { h, page, list, counts, copy } = await load(base, genre, p);
    if (page > list.pages) notFound();
    const href = countryHubHref(h);
    const other = genreBySlug(h.genre)!;
    const more = [{ label: `${h.name} lainnya`, links: [
      { href: `/genre/${other.slug}`, label: `Drama dan Film ${other.name}` },
      { href: catHref(h), label: `Semua ${h.category}` },
    ] }];
    return <HubPage copy={copy} crumb={[{ href: catHref(h), label: h.category }, { href, label: h.name }]}
      items={list.items} page={page} pages={list.pages} href={(n) => pagedHref(href, n)} related={[...more, ...hubLinks(counts, href)]} />;
  }

  return { generateStaticParams, generateMetadata, Page };
}
