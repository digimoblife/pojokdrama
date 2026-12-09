import Link from "next/link";
import { Pager } from "./Pager";
import { Poster } from "./Poster";
import type { TitleCard } from "@/lib/titles";
import type { HubCopy } from "@/lib/hubs";

export type HubLink = { href: string; label: string };

/** Halaman hub (ongoing, tamat, genre, tahun): judul, pengantar, kisi poster berhalaman, dan tautan ke hub lain. */
export function HubPage({ copy, crumb, items, page, pages, href, related }: {
  copy: HubCopy; crumb: HubLink[]; items: TitleCard[]; page: number; pages: number; href: (p: number) => string; related: { label: string; links: HubLink[] }[];
}) {
  return (
    <div className="container">
      <div className="crumbs">
        <Link href="/">Beranda</Link>
        {crumb.map((c, i) => <span key={c.href}> / {i < crumb.length - 1 || page > 1 ? <Link href={c.href}>{c.label}</Link> : c.label}</span>)}
        {page > 1 ? ` / Halaman ${page}` : ""}
      </div>
      <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-.02em" }}>
        {copy.h1}{page > 1 ? <span className="mu" style={{ fontWeight: 600, fontSize: 18 }}> · Halaman {page}</span> : null}
      </h1>
      {page === 1 && <p className="mu" style={{ marginTop: 4, marginBottom: 16, maxWidth: 720 }}>{copy.intro}</p>}
      {items.length ? (
        <>
          <div className="grid">{items.map((t) => <Poster key={t.id} t={t} />)}</div>
          <Pager page={page} pages={pages} href={href} />
        </>
      ) : (
        <div className="card" style={{ textAlign: "center", padding: 40 }}>
          <p className="mu">Belum ada judul di sini.</p>
          <p style={{ marginTop: 8 }}><Link href="/katalog" style={{ color: "var(--ln)", fontWeight: 700 }}>Lihat katalog</Link></p>
        </div>
      )}
      {related.filter((r) => r.links.length).map((r) => (
        <nav key={r.label} className="hubl" aria-label={r.label}>
          <h2>{r.label}</h2>
          <div className="fs">{r.links.map((l) => <Link key={l.href} className="fchip" href={l.href}>{l.label}</Link>)}</div>
        </nav>
      ))}
    </div>
  );
}
