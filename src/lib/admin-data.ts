import "server-only";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";

export type SourceRow = { sourceId: number; number: number; label: string; quality: string; url: string; status: string | null; checkedAt: Date | null };

export async function sourceRows(titleId: number, type: "film" | "series"): Promise<SourceRow[]> {
  const { mediaSources: m, episodes: e } = schema;
  if (type === "film") {
    const r = await db.select().from(m).where(eq(m.titleId, titleId)).orderBy(m.quality);
    return r.map((x) => ({ sourceId: x.id, number: 0, label: "Film", quality: x.quality, url: x.originUrl, status: x.checkStatus, checkedAt: x.checkedAt }));
  }
  const r = await db.select({ m, n: e.number, l: e.label }).from(m).innerJoin(e, eq(e.id, m.episodeId)).where(eq(e.titleId, titleId)).orderBy(e.number, m.quality);
  return r.map((x) => ({ sourceId: x.m.id, number: x.n, label: `Episode ${x.l ?? x.n}`, quality: x.m.quality, url: x.m.originUrl, status: x.m.checkStatus, checkedAt: x.m.checkedAt }));
}

export async function countProblemSources() {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.mediaSources)
    .where(sql`${schema.mediaSources.checkStatus} is not null and ${schema.mediaSources.checkStatus} <> 'ok'`);
  return r.n;
}
