import { and, eq, ilike, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { authorize } from "@/lib/catalog-api/guard";
import { ApiError, fail, ok } from "@/lib/catalog-api/http";

export const dynamic = "force-dynamic";
const { titles, titleExternalIds, episodes } = schema;

export const titleView = (t: typeof titles.$inferSelect, ext: { source: string; sourceSlug: string }[], available: number) => ({
  id: t.id, source: ext[0]?.source ?? null, source_slug: ext[0]?.sourceSlug ?? null,
  external_ids: ext.map((e) => ({ source: e.source, source_slug: e.sourceSlug })),
  type: t.type, slug: t.slug, title: t.title, year: t.year, category: t.category,
  status: t.seriesState === "complete" ? "completed" : t.seriesState === "ongoing" ? "ongoing" : "unknown",
  publication: t.status, quarantine_reason: t.quarantineReason,
  total_episodes: t.totalEpisodes, available_episodes: available, schedule: t.schedule,
  poster_status: t.posterPath ? "ready" : t.posterError ? "failed" : t.posterSourceUrl ? "queued" : "none", poster_error: t.posterError,
  updated_at: t.updatedAt.toISOString(), version: t.version,
});

export async function GET(req: Request) {
  try {
    await authorize(req, "catalog:read");
    const u = new URL(req.url);
    const source = u.searchParams.get("source")?.trim().toLowerCase(), slug = u.searchParams.get("source_slug")?.trim();
    const search = u.searchParams.get("search")?.trim();
    const page = Math.max(1, parseInt(u.searchParams.get("page") ?? "1") || 1);
    const per = Math.min(100, Math.max(1, parseInt(u.searchParams.get("per_page") ?? "20") || 20));
    if (!(source && slug) && !search) throw new ApiError("VALIDATION_ERROR", "Isi source dan source_slug, atau search");
    const avail = sql<number>`(case when ${titles.type} = 'film' then (select least(count(*), 1)::int from media_sources m where m.title_id = ${titles.id}) else (select count(*)::int from ${episodes} e where e.title_id = ${titles.id} and e.status = 'ok') end)`;
    const base = db.select({ t: titles, available: avail }).from(titles);
    let rows: { t: typeof titles.$inferSelect; available: number }[];
    let total: number;
    if (source && slug) {
      rows = await base.innerJoin(titleExternalIds, eq(titleExternalIds.titleId, titles.id))
        .where(and(eq(titleExternalIds.source, source), eq(titleExternalIds.sourceSlug, slug))).limit(1);
      total = rows.length;
    } else {
      const like = `%${search!.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      const w = ilike(titles.title, like);
      rows = await base.where(w).orderBy(titles.title).limit(per).offset((page - 1) * per);
      [{ n: total }] = await db.select({ n: sql<number>`count(*)::int` }).from(titles).where(w);
    }
    const ids = rows.map((r) => r.t.id);
    const exts = ids.length ? await db.select().from(titleExternalIds).where(inArray(titleExternalIds.titleId, ids)) : [];
    return ok({
      data: rows.map((r) => titleView(r.t, exts.filter((e) => e.titleId === r.t.id), r.available)),
      page, per_page: per, total,
    });
  } catch (e) { return fail(e); }
}
