import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HubPage } from "@/components/HubPage";
import { hubLinks, pageOf, pagedHref, stateCopy } from "@/lib/hubs";
import { hubBreakdown, hubCounts, listTitles } from "@/lib/titles";

type Props = { searchParams: Promise<{ page?: string }> };
const BASE = "/tamat";

async function load(rawPage?: string) {
  const page = pageOf(rawPage);
  const [list, b, counts] = await Promise.all([listTitles({ status: "complete", page }), hubBreakdown({ status: "complete" }), hubCounts()]);
  return { page, list, counts, copy: stateCopy("complete", list.total, b) };
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { page, list, copy } = await load((await searchParams).page);
  return {
    title: copy.title + (page > 1 ? ` - Halaman ${page}` : ""),
    description: copy.description + (page > 1 ? ` Halaman ${page}.` : ""),
    alternates: { canonical: pagedHref(BASE, page) },
    // Kosong: tetap bisa dibuka (tautan lama, menu), tetapi tidak diindeks.
    ...(list.total ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function TamatPage({ searchParams }: Props) {
  const { page, list, counts, copy } = await load((await searchParams).page);
  if (page > list.pages) notFound();
  return <HubPage copy={copy} crumb={[{ href: BASE, label: "Tamat" }]} items={list.items} page={page} pages={list.pages}
    href={(n) => pagedHref(BASE, n)} related={hubLinks(counts, BASE)} />;
}
