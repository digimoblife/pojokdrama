import Link from "next/link";
import { LEGAL_ORDER, LEGAL_TITLES } from "@/lib/legal";
import type { HubLink } from "./HubPage";

/** hubs: tautan hub (status, genre, tahun) supaya semua halaman hub tertaut dari setiap halaman. */
export function Footer({ hubs = [] }: { hubs?: { label: string; links: HubLink[] }[] }) {
  return (
    <footer>
      <div className="container">
        {hubs.filter((h) => h.links.length).map((h) => (
          <nav key={h.label} className="fl fhub" aria-label={h.label}>
            <b>{h.label}</b>
            {h.links.map((l) => <Link key={l.href} href={l.href}>{l.label.replace(/ \(\d+\)$/, "")}</Link>)}
          </nav>
        ))}
        <nav className="fl" aria-label="Informasi">
          {LEGAL_ORDER.map((k) => <Link key={k} href={`/info/${k}`}>{LEGAL_TITLES[k]}</Link>)}
          <Link href="/bantuan/lapor">Laporkan masalah</Link>
        </nav>
        <p>© 2026 Pojok Drama</p>
      </div>
    </footer>
  );
}
