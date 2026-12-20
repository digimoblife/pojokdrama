import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CatalogFilter } from "@/components/CatalogFilter";
import { Poster } from "@/components/Poster";
import { CatalogChips } from "@/components/CatalogChips";
import { Pager } from "@/components/Pager";
import { catalogFacets, hubCounts, isCategory, listTitles } from "@/lib/titles";
import { hubLinks } from "@/lib/hubs";
import { catalogCopy } from "@/lib/catalog-copy";
import { AgeGate } from "@/components/AgeGate";
import { ageOk } from "@/lib/age";
import { catalogHref, type CatalogSel } from "@/lib/category-url";
import type { Category } from "@/db/schema";

/* Isi bersama /katalog dan halaman kategori berpath bersih (/drama-korea, /variety-show, ...; lib/category-url).
   `fixed` = kategori dari path; tanpa itu kategori dibaca dari ?kategori= (hanya 18+ dan Lainnya, sisanya
   sudah dibelokkan 301 oleh src/proxy.ts ke path bersih). */

type SP = { kategori?: string; q?: string; tipe?: string; status?: string; tahun?: string; genre?: string; page?: string };
export type CatalogProps = { searchParams: Promise<SP> };

/** Nomor halaman dari ?page=. Nilai tidak valid dianggap halaman 1. */
const pageOf = (v?: string) => (/^\d{1,4}$/.test(v ?? "") ? Math.max(1, Number(v)) : 1);

export function catalogRoute(fixed?: Category) {
  async function generateMetadata({ searchParams }: CatalogProps): Promise<Metadata> {
    const { kategori, q, tipe, status, tahun, genre, page: rawPage } = await searchParams;
    const page = pageOf(rawPage);
    const cat = fixed ?? (isCategory(kategori) ? kategori : undefined);
    const suffix = page > 1 ? ` - Halaman ${page}` : "";
    const copy = catalogCopy(cat);
    return {
      title: copy.title + suffix,
      description: copy.description + (page > 1 ? ` Halaman ${page}.` : ""),
      // Tiap halaman kanonik ke dirinya sendiri (bukan ke halaman 1), supaya judul di halaman berikutnya tetap ditemukan.
      alternates: { canonical: catalogHref({ kategori: cat }, page) },
      // Hasil pencarian tidak diindeks (halaman tipis dan tak terbatas jumlahnya), tetapi tautannya tetap diikuti.
      ...(cat === "18+" || q || tipe || status || tahun || genre ? { robots: { index: false, follow: true } } : {}),
    };
  }

  async function Page({ searchParams }: CatalogProps) {
    const sp = await searchParams;
    const category = fixed ?? (isCategory(sp.kategori) ? sp.kategori : undefined);
    const q = sp.q?.trim().slice(0, 80) || undefined;
    const tipe = sp.tipe === "film" || sp.tipe === "series" ? sp.tipe : undefined;
    const status = sp.status === "ongoing" || sp.status === "complete" ? sp.status : undefined;
    const tahun = /^\d{4}$/.test(sp.tahun ?? "") ? Number(sp.tahun) : undefined;
    const genre = sp.genre?.trim().slice(0, 40) || undefined;
    const page = pageOf(sp.page);
    if (category === "18+" && !(await ageOk())) return <AgeGate next={catalogHref({ kategori: category, q, tipe, status, tahun: tahun ? String(tahun) : undefined, genre }, page)} />;
    const [list, facets, hubs] = await Promise.all([listTitles({ category, q, tipe, status, tahun, genre, page }), catalogFacets(), hubCounts()]);
    if (page > list.pages) notFound();
    const copy = catalogCopy(category);
    const clean: CatalogSel = { kategori: category, q, tipe, status, tahun: tahun ? String(tahun) : undefined, genre };
    return (
      <div className="container">
        <div className="crumbs"><Link href="/">Beranda</Link> / {category ? <><Link href="/katalog">Katalog</Link> / {category}</> : "Katalog"}{page > 1 ? ` / Halaman ${page}` : ""}</div>
        <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-.02em" }}>{copy.h1}{page > 1 ? <span className="mu" style={{ fontWeight: 600, fontSize: 18 }}> · Halaman {page}</span> : null}</h1>
        {page === 1 && !q && <p className="mu" style={{ marginTop: 4, marginBottom: 12, maxWidth: 720 }}>{copy.intro}</p>}
        <CatalogFilter category={category} q={q} count={list.total} />
        <CatalogChips sel={clean} years={facets.years} genres={facets.genres} />
        {q && (
          <p className="mu" style={{ marginBottom: 12 }}>
            Hasil untuk “{q}” · <Link href={catalogHref({ kategori: category })} style={{ color: "var(--ln)", fontWeight: 700 }}>Hapus</Link>
          </p>
        )}
        {list.items.length ? (
          <>
            <div className="grid">{list.items.map((t) => <Poster key={t.id} t={t} />)}</div>
            <Pager page={list.page} pages={list.pages} href={(n) => catalogHref(clean, n)} />
          </>
        ) : (
          <div className="card" style={{ textAlign: "center", padding: 40 }}>
            <h2 style={{ fontSize: 18 }}>Judul tidak ditemukan</h2>
            <p className="mu" style={{ marginTop: 6 }}>Coba kata kunci atau filter lain.</p>
          </div>
        )}
        {/* Tautan ke hub yang bisa diindeks (chip filter di atas memakai ?query yang noindex). */}
        {hubLinks(hubs).filter((r) => r.links.length).map((r) => (
          <nav key={r.label} className="hubl" aria-label={r.label}>
            <h2>Jelajahi: {r.label.toLowerCase()}</h2>
            <div className="fs">{r.links.map((l) => <Link key={l.href} className="fchip" href={l.href}>{l.label}</Link>)}</div>
          </nav>
        ))}
      </div>
    );
  }

  return { generateMetadata, Page };
}
