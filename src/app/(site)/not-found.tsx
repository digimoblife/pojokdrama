import Link from "next/link";
import { NotFoundHint } from "@/components/NotFoundHint";
import { Poster, Row } from "@/components/Poster";
import { latestTitles, popularThisWeek, type TitleCard } from "@/lib/titles";

/** Baris rekomendasi di 404. Gagal diam-diam: halaman ini tidak boleh ikut rusak bila database bermasalah. */
async function suggestions(): Promise<TitleCard[]> {
  try {
    const pop = await popularThisWeek(6);
    return pop.length >= 4 ? pop : await latestTitles(6);
  } catch { return []; }
}

export default async function NotFound() {
  const cards = await suggestions();
  return (
    <div className="container">
      <section className="nf">
        <div className="nf404" role="img" aria-label="404">
          4
          <svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="currentColor" /><path d="M26 19v26l22-13z" fill="#fff" /></svg>
          4
        </div>
        <h1>Adegan ini hilang dari naskah</h1>
        <p className="mu">Halaman atau judul yang kamu cari tidak ada, atau sudah dipindahkan. Coba cari judulnya di bawah.</p>
        <form className="nfsearch" action="/katalog" method="get" role="search">
          <input name="q" placeholder="Cari judul drama atau film" aria-label="Cari judul" autoComplete="off" maxLength={80} />
          <button type="submit">Cari</button>
        </form>
        <NotFoundHint />
        <div className="nfacts">
          <Link className="btn pri lg" href="/">Ke beranda</Link>
          <Link className="btn gh lg" href="/katalog">Lihat katalog</Link>
        </div>
      </section>
      {cards.length > 0 && (
        <Row title="Sedang populer minggu ini" href="/katalog">
          {cards.map((t) => <Poster key={t.id} t={t} />)}
        </Row>
      )}
    </div>
  );
}
