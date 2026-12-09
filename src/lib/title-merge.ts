/* Rencana penggabungan judul ganda (audit SEO: ~37% URL di sitemap adalah judul yang sama dengan slug
   berbeda, misalnya /series/voice-2017 dan /series/drama-korea-voice-2017-2017). Murni, tanpa database:
   skrip scripts/merge-duplicates.ts yang menjalankan rencana ini. */
import { cleanTitle, titleSlug } from "./title-clean";

export type MergeRow = {
  id: number;
  type: "film" | "series";
  category: string;
  title: string;
  year: number;
  slug: string;
  status: "draft" | "published" | "hidden";
  episodes: number;
};

export type MergePlan = {
  keeper: MergeRow;
  /** Judul utama setelah dirapikan (sama dengan keeper.title bila tidak berubah). */
  title: string;
  /** Slug baru untuk keeper, atau null bila tetap. */
  slug: string | null;
  /** Judul lain yang digabung ke keeper (disembunyikan, slugnya dialihkan). */
  dups: MergeRow[];
  /** Keeper ikut ditayangkan karena salah satu duplikatnya tayang. */
  publish: boolean;
  notes: string[];
};

const DOUBLE_YEAR = /-(\d{4})-\1(?:-|$)/;

/** Kelompokkan per (tipe, tahun, judul rapi). Hanya kelompok yang perlu diubah yang dikembalikan. */
export function planMerges(rows: MergeRow[]): MergePlan[] {
  const groups = new Map<string, MergeRow[]>();
  for (const r of rows) {
    // Tahun di akhir judul diabaikan untuk pengelompokan: "Obsessed 2014" dan "Film Korea Obsessed 2014"
    // (dirapikan menjadi "Obsessed") adalah film yang sama.
    const base = cleanTitle(r.title, r.year).replace(new RegExp(`\\s+${r.year}$`), "");
    const k = `${r.type}|${r.year}|${base.toLowerCase()}`;
    const g = groups.get(k);
    if (g) g.push(r); else groups.set(k, [r]);
  }
  const takenSlugs = new Set(rows.map((r) => r.slug));
  const takenKeys = new Set(rows.map((r) => `${r.title}|${r.year}|${r.category}`.toLowerCase()));
  const plans: MergePlan[] = [];

  for (const g of groups.values()) {
    // Judul utama mengikuti baris yang aslinya sudah bersih (tidak diubah cleanTitle), bila ada.
    const tidy = g.find((r) => cleanTitle(r.title, r.year) === r.title);
    const clean = tidy ? tidy.title : cleanTitle(g[0].title, g[0].year);
    const want = titleSlug(clean, g[0].year);
    const score = (r: MergeRow) => [
      r.slug === want ? 1 : 0,
      r.title === clean ? 1 : 0,
      r.status === "published" ? 1 : 0,
      r.episodes,
      -r.id,
    ];
    const sorted = [...g].sort((a, b) => {
      const x = score(a), y = score(b);
      for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i];
      return 0;
    });
    const [keeper, ...dups] = sorted;
    const notes: string[] = [];

    let title = keeper.title;
    if (keeper.title !== clean) {
      const key = `${clean}|${keeper.year}|${keeper.category}`.toLowerCase();
      if (takenKeys.has(key)) notes.push(`judul "${clean}" sudah dipakai judul lain di kategori ${keeper.category}, judul tidak diganti`);
      else { title = clean; takenKeys.add(key); }
    }

    let slug: string | null = null;
    const dirtySlug = DOUBLE_YEAR.test(keeper.slug) || title !== keeper.title || dups.length > 0;
    if (keeper.slug !== want && dirtySlug) {
      if (takenSlugs.has(want)) notes.push(`slug ${want} sudah dipakai, slug tetap ${keeper.slug}`);
      else { slug = want; takenSlugs.add(want); }
    }

    if (!dups.length && title === keeper.title && !slug) continue;
    const publish = keeper.status !== "published" && dups.some((d) => d.status === "published");
    plans.push({ keeper, title, slug, dups, publish, notes });
  }
  return plans.sort((a, b) => a.keeper.id - b.keeper.id);
}
