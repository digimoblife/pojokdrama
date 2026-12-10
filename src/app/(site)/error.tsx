"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

/** Gangguan tak terduga di halaman situs (500). Tanpa data dari database: halaman ini harus tetap tampil saat database bermasalah. */
export default function SiteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [tries, setTries] = useState(0);
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="container">
      <meta name="robots" content="noindex" />
      <div className="nfplayer" aria-hidden="true">
        <div className="nfscr"><div><div className="nfspin" /><small>Memuat… ada yang tersangkut</small></div></div>
        <div className="nfbar"><span>▶</span><div className="nftr"><i /><b /></div><span>00:00</span></div>
      </div>
      <section className="nf nferr">
        <h1>Putarannya terhenti sebentar</h1>
        <p className="mu">
          {tries > 1 ? "Masih terganggu. Coba lagi beberapa menit lagi. " : "Ada gangguan di pihak kami, bukan salahmu. Coba muat ulang. "}
          Kalau tetap begini, ceritakan lewat <Link href="/bantuan/lapor" className="nflink">Laporkan masalah</Link>.
        </p>
        <div className="nfacts">
          <button className="btn pri lg" onClick={() => { setTries((n) => n + 1); reset(); }}>Coba lagi</button>
          <Link className="btn gh lg" href="/">Ke beranda</Link>
        </div>
        {error.digest && <p className="nfdigest">Kode gangguan: <code>{error.digest}</code></p>}
      </section>
    </div>
  );
}
