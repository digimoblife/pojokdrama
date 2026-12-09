import type { Metadata } from "next";
import Link from "next/link";
import { CatalogFilter } from "@/components/CatalogFilter";
import { Poster } from "@/components/Poster";
import { CatalogChips } from "@/components/CatalogChips";
import { catalogFacets, isCategory, listTitles } from "@/lib/titles";

type Props = { searchParams: Promise<{ kategori?: string; q?: string; tipe?: string; status?: string; tahun?: string; genre?: string }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { kategori, q, tipe, status, tahun, genre } = await searchParams;
  return {
    title: isCategory(kategori) ? `Nonton ${kategori} Sub Indo` : "Semua Judul",
    description: isCategory(kategori) ? `Daftar ${kategori} sub indo terbaru di PojokDrama, lengkap dengan sinopsis dan daftar episode.` : "Semua drama, film, dan variety show sub indo di PojokDrama.",
    alternates: { canonical: isCategory(kategori) ? `/katalog?kategori=${encodeURIComponent(kategori)}` : "/katalog" },
    // Hasil pencarian tidak diindeks (halaman tipis dan tak terbatas jumlahnya), tetapi tautannya tetap diikuti.
    ...(q || tipe || status || tahun || genre ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function Katalog({ searchParams }: Props) {
  const sp = await searchParams;
  const category = isCategory(sp.kategori) ? sp.kategori : undefined;
  const q = sp.q?.trim().slice(0, 80) || undefined;
  const tipe = sp.tipe === "film" || sp.tipe === "series" ? sp.tipe : undefined;
  const status = sp.status === "ongoing" || sp.status === "complete" ? sp.status : undefined;
  const tahun = /^\d{4}$/.test(sp.tahun ?? "") ? Number(sp.tahun) : undefined;
  const genre = sp.genre?.trim().slice(0, 40) || undefined;
  const [list, facets] = await Promise.all([listTitles({ category, q, tipe, status, tahun, genre }), catalogFacets()]);
  return (
    <div className="container">
      <div className="crumbs"><Link href="/">Beranda</Link> / Katalog{category ? ` / ${category}` : ""}</div>
      <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-.02em" }}>{category ?? "Semua judul"}</h1>
      <CatalogFilter category={category} q={q} count={list.length} />
      <CatalogChips sel={{ kategori: category, q, tipe, status, tahun: tahun ? String(tahun) : undefined, genre }} years={facets.years} genres={facets.genres} />
      {q && (
        <p className="mu" style={{ marginBottom: 12 }}>
          Hasil untuk “{q}” · <Link href={category ? `/katalog?kategori=${encodeURIComponent(category)}` : "/katalog"} style={{ color: "var(--ln)", fontWeight: 700 }}>Hapus</Link>
        </p>
      )}
      {list.length ? (
        <div className="grid">{list.map((t) => <Poster key={t.id} t={t} />)}</div>
      ) : (
        <div className="card" style={{ textAlign: "center", padding: 40 }}>
          <h2 style={{ fontSize: 18 }}>Judul tidak ditemukan</h2>
          <p className="mu" style={{ marginTop: 6 }}>Coba kata kunci atau filter lain.</p>
        </div>
      )}
    </div>
  );
}
