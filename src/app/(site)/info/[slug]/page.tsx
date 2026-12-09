import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LEGAL_HTML, LEGAL_ORDER, LEGAL_TITLES, type LegalKey } from "@/lib/legal";

type Props = { params: Promise<{ slug: string }> };
const valid = (s: string): s is LegalKey => (LEGAL_ORDER as string[]).includes(s);

export function generateStaticParams() { return LEGAL_ORDER.map((slug) => ({ slug })); }
export const dynamicParams = false;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return valid(slug) ? { title: LEGAL_TITLES[slug] } : {};
}

export default async function Info({ params }: Props) {
  const { slug } = await params;
  if (!valid(slug)) notFound();
  return (
    <div className="container">
      <div className="crumbs"><Link href="/">Beranda</Link> / {LEGAL_TITLES[slug]}</div>
      <article className="legal">
        <h1>{LEGAL_TITLES[slug]}</h1>
        <div dangerouslySetInnerHTML={{ __html: LEGAL_HTML[slug] }} />
      </article>
    </div>
  );
}
