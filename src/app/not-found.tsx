import type { Metadata } from "next";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { categoryCounts } from "@/lib/titles";
import SiteNotFound from "./(site)/not-found";

/* 404 untuk URL tanpa rute, termasuk judul yang tidak ada (proxy me-rewrite ke sini). Berada di luar grup
   (site), jadi tidak melewati loading.tsx: Next membalas status 404 asli, bukan 200 + noindex.
   Tampilannya sama dengan halaman situs (menu dan footer). */
export const metadata: Metadata = {
  title: "Halaman tidak ditemukan",
  // Deskripsi sendiri, bukan deskripsi beranda yang diwarisi dari layout (audit SEO). Next menambah noindex otomatis.
  description: "Halaman yang kamu cari di PojokDrama tidak ada atau sudah dipindahkan. Cari judul drama atau film lain, atau lihat yang sedang populer.",
};

export default async function NotFound() {
  const counts = await categoryCounts().catch(() => undefined);
  return (
    <div id="app">
      {counts && <Nav counts={counts} />}
      <main><SiteNotFound /></main>
      <Footer />
    </div>
  );
}
