import "server-only";
import { and, eq, like, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { COUNTRY_BY_CATEGORY, type TitlePlan } from "./import";
import { slugify } from "./slug";
import { titleSlug } from "./title-clean";

const { titles, episodes, mediaSources } = schema;

export type CommitStats = { created: number; updated: number; episodes: number; sources: number };

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function uniqueSlug(tx: Tx, p: Pick<TitlePlan, "title" | "year" | "category">): Promise<string> {
  const base = titleSlug(p.title, p.year);
  const candidates = [base, `${base}-${slugify(p.category)}`];
  for (const c of candidates) {
    const [hit] = await tx.select({ id: titles.id }).from(titles).where(eq(titles.slug, c)).limit(1);
    // Slug yang sudah dipakai sebagai pengalihan tetap milik judul tujuannya.
    const [moved] = hit ? [] : await tx.select({ id: schema.titleRedirects.titleId }).from(schema.titleRedirects).where(eq(schema.titleRedirects.slug, c)).limit(1);
    if (!hit && !moved) return c;
  }
  const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(titles).where(like(titles.slug, `${base}%`));
  return `${base}-${n + 1}`;
}

/** Terapkan rencana impor. Idempotent: kunci (judul, tahun, kategori). Judul yang sudah ada diperbarui
    (metadata terisi menimpa, kolom kosong tidak menghapus data lama) dan status lamanya dipertahankan. */
export async function commitImport(plan: TitlePlan[], status: "published" | "draft"): Promise<CommitStats> {
  const stats: CommitStats = { created: 0, updated: 0, episodes: 0, sources: 0 };
  await db.transaction(async (tx) => {
    for (const p of plan) {
      const [existing] = await tx.select().from(titles)
        .where(and(eq(titles.title, p.title), eq(titles.year, p.year), eq(titles.category, p.category))).limit(1);
      let titleId: number;
      const maxEp = p.type === "series" ? Math.max(...p.episodes.map((e) => e.number)) : null;

      if (existing) {
        titleId = existing.id;
        await tx.update(titles).set({
          director: p.director ?? existing.director,
          cast: p.cast.length ? p.cast : existing.cast,
          // Sinopsis yang sudah ditulis ulang atau diedit admin tidak ditimpa; versi impor disimpan di overviewSource.
          ...(existing.overviewEditedAt
            ? { overviewSource: p.overview ?? existing.overviewSource }
            : { overview: p.overview ?? existing.overview }),
          posterSourceUrl: p.posterUrl ?? existing.posterSourceUrl,
          releaseDate: p.releaseDate ?? existing.releaseDate,
          // URL poster berganti: antrekan unduh ulang (poster lama tetap tampil sampai yang baru siap).
          ...(p.posterUrl && p.posterUrl !== existing.posterSourceUrl ? { posterCheckedAt: null, posterError: null } : {}),
          tags: p.tags.length ? Array.from(new Set([...existing.tags, ...p.tags])) : existing.tags,
          totalEpisodes: p.type === "series" ? Math.max(existing.totalEpisodes ?? 0, maxEp ?? 0) : null,
        }).where(eq(titles.id, titleId));
        stats.updated++;
      } else {
        const [row] = await tx.insert(titles).values({
          type: p.type, category: p.category, slug: await uniqueSlug(tx, p), title: p.title, year: p.year,
          director: p.director, cast: p.cast, overview: p.overview, posterSourceUrl: p.posterUrl, releaseDate: p.releaseDate ?? null, tags: p.tags,
          country: COUNTRY_BY_CATEGORY[p.category] ?? null,
          seriesState: p.type === "series" ? "complete" : null,
          totalEpisodes: maxEp,
          status, publishedAt: status === "published" ? new Date() : null,
        }).returning({ id: titles.id });
        titleId = row.id;
        stats.created++;
      }

      for (const e of p.episodes) {
        let epId: number | null = null;
        if (p.type === "series") {
          const [er] = await tx.insert(episodes).values({ titleId, number: e.number, label: e.label || null })
            .onConflictDoUpdate({ target: [episodes.titleId, episodes.number], set: { number: e.number, label: e.label || null } })
            .returning({ id: episodes.id });
          epId = er.id;
          stats.episodes++;
        }
        for (const [q, url] of [["480", e.url480], ["720", e.url720]] as const) {
          // URL baru menimpa yang lama dan status cek diulang dari awal.
          const values = epId == null ? { titleId, quality: q, originUrl: url } : { episodeId: epId, quality: q, originUrl: url };
          await tx.insert(mediaSources).values(values).onConflictDoUpdate({
            target: epId == null ? [mediaSources.titleId, mediaSources.quality] : [mediaSources.episodeId, mediaSources.quality],
            set: { originUrl: url, checkStatus: null, checkedAt: null },
          });
          stats.sources++;
        }
      }
    }
  });
  return stats;
}
