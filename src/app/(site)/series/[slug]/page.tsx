import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TitlePage } from "@/components/TitlePage";
import { titleMetadata } from "@/lib/title-meta";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ ep?: string; play?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return titleMetadata("series", (await params).slug);
}

export default async function Page({ params, searchParams }: Props) {
  const [{ slug }, { ep, play }] = await Promise.all([params, searchParams]);
  if (!slug) notFound();
  return <TitlePage type="series" slug={slug} ep={ep} play={play === "1"} />;
}
