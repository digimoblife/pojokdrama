import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HubPage } from "@/components/HubPage";
import { HUB_MIN, hubLinks, hubYears, pageOf, pagedHref, yearCopy } from "@/lib/hubs";
import { hubBreakdown, hubCounts, listTitles } from "@/lib/titles";

type Props = { params: Promise<{ tahun: string }>; searchParams: Promise<{ page?: string }> };

// Rentang tahun tetap; tahun lain 404 sungguhan. Tahun tanpa judul tetap ada tetapi noindex.
export function generateStaticParams() { return hubYears().map((y) => ({ tahun: String(y) })); }
export const dynamicParams = false;

async function load(tahun: string, rawPage?: string) {
  const y = Number(tahun);
  if (!hubYears().includes(y)) notFound();
  const page = pageOf(rawPage);
  const [list, b, counts] = await Promise.all([listTitles({ tahun: y, page }), hubBreakdown({ tahun: y }), hubCounts()]);
  return { y, page, list, counts, copy: yearCopy(y, list.total, b) };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ tahun }, { page: p }] = await Promise.all([params, searchParams]);
  const { y, page, list, copy } = await load(tahun, p);
  return {
    title: copy.title + (page > 1 ? ` - Halaman ${page}` : ""),
    description: copy.description + (page > 1 ? ` Halaman ${page}.` : ""),
    alternates: { canonical: pagedHref(`/tahun/${y}`, page) },
    ...(list.total < HUB_MIN ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function TahunPage({ params, searchParams }: Props) {
  const [{ tahun }, { page: p }] = await Promise.all([params, searchParams]);
  const { y, page, list, counts, copy } = await load(tahun, p);
  if (page > list.pages) notFound();
  const base = `/tahun/${y}`;
  return <HubPage copy={copy} crumb={[{ href: "/katalog", label: "Katalog" }, { href: base, label: `Tahun ${y}` }]} items={list.items} page={page} pages={list.pages}
    href={(n) => pagedHref(base, n)} related={hubLinks(counts, base)} />;
}
