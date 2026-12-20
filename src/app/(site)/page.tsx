import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { SITE_NAME, SITE_URL } from "@/lib/config";
import { tidyOverview } from "@/lib/seo";
import { Icon } from "@/components/Icon";
import { Poster, Row } from "@/components/Poster";
import { ContinueRow, SimilarRow } from "@/components/HomeRows";
import { PromoStrip } from "@/components/NewUserPromo";
import { categoryHref } from "@/lib/category-url";
import { byCategory, featuredSeries, latestTitles, popularThisWeek, titleHref } from "@/lib/titles";

export const metadata: Metadata = { alternates: { canonical: "/" } };

const site = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite", "@id": `${SITE_URL}/#website`, name: SITE_NAME, url: SITE_URL, inLanguage: "id-ID",
      potentialAction: { "@type": "SearchAction", target: `${SITE_URL}/katalog?q={search_term_string}`, "query-input": "required name=search_term_string" },
    },
    { "@type": "Organization", "@id": `${SITE_URL}/#org`, name: SITE_NAME, url: SITE_URL, logo: { "@type": "ImageObject", url: `${SITE_URL}/icon-512.png`, width: 512, height: 512 } },
  ],
};

export default async function Home() {
  const [feat, latest, pop, kor, chn, vs, rm, fk] = await Promise.all([
    featuredSeries(), latestTitles(15), popularThisWeek(14), byCategory("Drama Korea"), byCategory("Drama China"),
    byCategory("Variety Show"), byCategory("Running Man"), byCategory("Film Korea"),
  ]);
  return (
    <div className="container">
      <JsonLd data={site} />
      {/* H1 tetap menjelaskan situs; judul unggulan yang berganti-ganti memakai H2 (audit SEO). */}
      <h1 className="hometitle">Nonton Drama Korea, China, Jepang, Thailand, dan Film Sub Indo</h1>
      {feat && (
        <section className="hero">
          <div>
            <div className="herotags">
              {feat.card.isNew && <span className="badge b-pk">Baru tayang</span>}
              {feat.card.seriesState === "ongoing" && (
                <span className="badge b-ok">Ongoing · Eps {feat.card.releasedEpisodes} dari {feat.card.totalEpisodes}</span>
              )}
            </div>
            <h2 className="herot">Nonton {feat.card.title} sub indo</h2>
            <p className="lead">{tidyOverview(feat.overview)}</p>
            <div className="acts">
              <Link className="btn pri lg" href={titleHref(feat.card, 1)}><Icon name="play" />Tonton sekarang</Link>
              <Link className="btn gh lg" href={titleHref(feat.card)}>Detail</Link>
            </div>
          </div>
          <div className="heropic"><Poster t={feat.card} priority /></div>
        </section>
      )}
      <PromoStrip />
      <ContinueRow />
      <Row title="Baru Tayang" href="/katalog">{latest.filter((t) => t.id !== feat?.card.id).slice(0, 14).map((t) => <Poster key={t.id} t={t} />)}</Row>
      {pop.length > 0 && <Row title="Sedang Populer Minggu Ini">{pop.map((t, i) => <Poster key={t.id} t={t} rank={i + 1} />)}</Row>}
      <SimilarRow />
      <Row title="Drama Korea" href={categoryHref("Drama Korea")}>{kor.map((t) => <Poster key={t.id} t={t} />)}</Row>
      <Row title="Drama China" href={categoryHref("Drama China")}>{chn.map((t) => <Poster key={t.id} t={t} />)}</Row>
      <Row title="Variety Show" href={categoryHref("Variety Show")}>{vs.map((t) => <Poster key={t.id} t={t} />)}</Row>
      <Row title="Running Man" href={categoryHref("Running Man")}>{rm.map((t) => <Poster key={t.id} t={t} />)}</Row>
      <Row title="Film Korea" href={categoryHref("Film Korea")}>{fk.map((t) => <Poster key={t.id} t={t} />)}</Row>
    </div>
  );
}
