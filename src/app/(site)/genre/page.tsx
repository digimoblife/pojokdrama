import type { Metadata } from "next";
import Link from "next/link";
import { GENRES, HUB_MIN, hubLinks } from "@/lib/hubs";
import { hubCounts } from "@/lib/titles";

export const metadata: Metadata = {
  title: "Genre Drama dan Film Sub Indo",
  description: "Jelajahi drama Korea, drama China, dan film sub indo per genre: romantis, komedi, thriller, misteri, aksi, fantasi, sejarah, horor, dan lainnya.",
  alternates: { canonical: "/genre" },
};

export default async function GenreIndex() {
  const c = await hubCounts();
  const list = GENRES.filter((g) => (c.genres[g.slug] ?? 0) >= HUB_MIN).sort((a, b) => (c.genres[b.slug] ?? 0) - (c.genres[a.slug] ?? 0));
  return (
    <div className="container">
      <div className="crumbs"><Link href="/">Beranda</Link> / Genre</div>
      <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-.02em" }}>Genre Drama dan Film Sub Indo</h1>
      <p className="mu" style={{ marginTop: 4, marginBottom: 16, maxWidth: 720 }}>Pilih genre untuk melihat drama Korea, drama China, dan film sub indo yang cocok dengan selera kamu.</p>
      <ul className="genrel">
        {list.map((g) => (
          <li key={g.slug}><Link href={`/genre/${g.slug}`}><b>{g.name}</b><span className="mu">{c.genres[g.slug]} judul</span><span>{g.blurb}</span></Link></li>
        ))}
      </ul>
      {hubLinks(c).filter((r) => r.label !== "Genre" && r.links.length).map((r) => (
        <nav key={r.label} className="hubl" aria-label={r.label}>
          <h2>{r.label}</h2>
          <div className="fs">{r.links.map((l) => <Link key={l.href} className="fchip" href={l.href}>{l.label}</Link>)}</div>
        </nav>
      ))}
    </div>
  );
}
