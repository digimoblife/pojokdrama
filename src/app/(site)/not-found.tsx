import Link from "next/link";

export default function NotFound() {
  return (
    <div className="container">
      <div className="ph">
        <h1>Halaman tidak ditemukan</h1>
        <p>Judul atau halaman yang kamu cari tidak ada atau sudah dipindahkan.</p>
        <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 18 }}>
          <Link className="btn pri lg" href="/">Ke beranda</Link>
          <Link className="btn gh lg" href="/katalog">Lihat katalog</Link>
        </div>
      </div>
    </div>
  );
}
