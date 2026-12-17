import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";

/* Aktivitas halaman per pengguna yang login (halaman apa, berapa lama). Tamu tidak dicatat di sini.
   Dihapus setelah RETENTION_DAYS (lihat runAggregation) atau saat akun dihapus. */

export const MAX_VIEW_SECONDS = 1800;
export const VIEW_ID = /^[A-Za-z0-9_-]{16,64}$/;

export async function recordView(p: { userId: number; viewId: string; path: string; titleId: number | null; episode: number | null; device: string | null }) {
  await db.insert(schema.userPageViews).values({ ...p }).onConflictDoNothing();
}

/** Perbarui lama halaman terlihat. Hanya pemilik tayangan yang bisa mengubah; nilai hanya naik dan dibatasi. */
export async function recordDuration(userId: number, viewId: string, seconds: number) {
  const s = Math.max(0, Math.min(MAX_VIEW_SECONDS, Math.round(seconds)));
  const v = schema.userPageViews;
  await db.update(v).set({ seconds: sql`greatest(${v.seconds}, ${s})` }).where(and(eq(v.viewId, viewId), eq(v.userId, userId)));
}

export type Activity = {
  totals: { views: number; seconds: number; days: number };
  pages: { key: string; label: string; views: number; seconds: number }[];
  categories: [string, number][];
  hours: number[];
  recent: { at: Date; label: string; path: string; seconds: number }[];
};

const WIB = "Asia/Jakarta";

/** Ringkasan kebiasaan satu pengguna dalam `days` hari terakhir. */
export async function activityOf(userId: number, days: number): Promise<Activity> {
  const since = sql`now() - make_interval(days => ${days})`;
  const v = sql`user_page_views v`;
  const [totals] = await db.execute<{ views: number; seconds: number; days: number }>(sql`
    select count(*)::int views, coalesce(sum(seconds), 0)::int seconds, count(distinct (started_at at time zone ${WIB})::date)::int days
    from ${v} where v.user_id = ${userId} and v.started_at >= ${since}`);
  const pages = await db.execute<{ key: string; label: string; views: number; seconds: number }>(sql`
    select coalesce('t' || v.title_id::text, v.path) key,
      coalesce(t.title, v.path) label, count(*)::int views, coalesce(sum(v.seconds), 0)::int seconds
    from ${v} left join titles t on t.id = v.title_id
    where v.user_id = ${userId} and v.started_at >= ${since}
    group by 1, 2 order by sum(v.seconds) desc, count(*) desc limit 15`);
  const cats = await db.execute<{ c: string; n: number }>(sql`
    select t.category c, coalesce(sum(v.seconds), 0)::int n from ${v} join titles t on t.id = v.title_id
    where v.user_id = ${userId} and v.started_at >= ${since} group by 1 order by 2 desc limit 6`);
  const hr = await db.execute<{ h: number; n: number }>(sql`
    select extract(hour from v.started_at at time zone ${WIB})::int h, count(*)::int n from ${v}
    where v.user_id = ${userId} and v.started_at >= ${since} group by 1`);
  const recent = await db.execute<{ at: Date; label: string; path: string; seconds: number; episode: number | null }>(sql`
    select v.started_at at, coalesce(t.title, v.path) label, v.path, v.seconds, v.episode from ${v} left join titles t on t.id = v.title_id
    where v.user_id = ${userId} order by v.started_at desc limit 40`);
  const hours = Array.from({ length: 24 }, (_, h) => hr.find((r) => r.h === h)?.n ?? 0);
  return {
    totals: totals ?? { views: 0, seconds: 0, days: 0 },
    pages: pages.map((p) => ({ key: p.key, label: p.label, views: p.views, seconds: p.seconds })),
    categories: cats.map((c) => [c.c, c.n]),
    hours,
    recent: recent.map((r) => ({ at: new Date(r.at), label: r.episode ? `${r.label} · Eps ${r.episode}` : r.label, path: r.path, seconds: r.seconds })),
  };
}
