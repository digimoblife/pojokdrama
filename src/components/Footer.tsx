import Link from "next/link";
import { LEGAL_ORDER, LEGAL_TITLES } from "@/lib/legal";

export function Footer() {
  return (
    <footer>
      <div className="container">
        <nav className="fl" aria-label="Informasi">
          {LEGAL_ORDER.map((k) => <Link key={k} href={`/info/${k}`}>{LEGAL_TITLES[k]}</Link>)}
          <Link href="/bantuan/lapor">Laporkan masalah</Link>
        </nav>
        <p>© 2026 Pojok Drama</p>
      </div>
    </footer>
  );
}
