import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { categoryCounts } from "@/lib/titles";
import { getSeo } from "@/lib/seo";
import { Analytics } from "@/components/Analytics";
import { Track } from "@/components/Track";

export const revalidate = 300;

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [counts, seo] = await Promise.all([categoryCounts(), getSeo()]);
  return (
    <div id="app">
      <Nav counts={counts} />
      <main>{children}</main>
      <Footer />
      <Analytics id={seo["seo.ga4_id"]} />
      <Track />
    </div>
  );
}
