/* URL bersih halaman kategori: /drama-korea, /variety-show, /running-man, dst. (docs/keyword-mapping.md bagian 2.2).
   Menggantikan /katalog?kategori=..., yang kini dibalas 301 oleh src/proxy.ts ke URL ini.
   18+ dan Lainnya tetap di /katalog?kategori=... (18+ dijaga gerbang usia dan noindex; Lainnya bukan halaman pilar).
   Murni (tanpa database) agar bisa dipakai di klien dan diuji. */
import type { Category } from "@/db/schema";

export const CATEGORY_SLUGS: Partial<Record<Category, string>> = {
  "Drama Korea": "drama-korea", "Drama China": "drama-china", "Drama Jepang": "drama-jepang", "Drama Thailand": "drama-thailand",
  "Film Korea": "film-korea", "Film China": "film-china", "Film Jepang": "film-jepang", "Film Thailand": "film-thailand",
  "Variety Show": "variety-show", "Running Man": "running-man",
};

export const categorySlug = (c?: string) => (c ? CATEGORY_SLUGS[c as Category] : undefined);

export function categoryBySlug(slug: string): Category | undefined {
  return (Object.keys(CATEGORY_SLUGS) as Category[]).find((c) => CATEGORY_SLUGS[c] === slug);
}

export type CatalogSel = { kategori?: string; q?: string; tipe?: string; status?: string; tahun?: string; genre?: string };

/** URL katalog untuk pilihan filter. Kategori yang punya slug memakai path bersih, sisa filter tetap query.
    Halaman 1 tanpa ?page. Spasi ditulis %20 (encodeURIComponent), sama dengan sitemap dan canonical. */
export function catalogHref(sel: CatalogSel, page = 1): string {
  const slug = categorySlug(sel.kategori);
  const p: string[] = [];
  for (const k of ["kategori", "q", "tipe", "status", "tahun", "genre"] as const) {
    if (k === "kategori" && slug) continue;
    if (sel[k]) p.push(`${k}=${encodeURIComponent(sel[k]!)}`);
  }
  if (page > 1) p.push(`page=${page}`);
  const base = slug ? `/${slug}` : "/katalog";
  return p.length ? `${base}?${p.join("&")}` : base;
}

/** Halaman kategori tanpa filter lain. */
export const categoryHref = (c: string) => catalogHref({ kategori: c });
