import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { categoryCounts, hubCounts } from "@/lib/titles";
import { hubLinks } from "@/lib/hubs";
import { getSeo } from "@/lib/seo";
import { Analytics } from "@/components/Analytics";
import { Track } from "@/components/Track";
import { PromoPopup } from "@/components/PromoPopup";

export const revalidate = 300;

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [counts, seo, hubs] = await Promise.all([categoryCounts(), getSeo(), hubCounts()]);
  return (
    <div id="app">
      <Nav counts={counts} />
      <main>{children}</main>
      <Footer hubs={hubLinks(hubs).map((h) => (h.label === "Genre" ? { ...h, links: [...h.links.slice(0, 8), { href: "/genre", label: "Semua genre" }] } : h))} />
      <Analytics id={seo["seo.ga4_id"]} />
      <Track />
      <PromoPopup />
    </div>
  );
}
