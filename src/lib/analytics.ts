import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { botName, deviceOf, type RefGroup } from "./analytics-core";

/* Analitik first-party (PRD 10.3): pencatatan kejadian, agregasi harian, dan pembersihan.
   Pencatatan tidak pernah melempar galat: analitik tidak boleh menggagalkan permintaan pengunjung. */

export type EventType =
  | "pageview" | "upgrade_click"
  | "play_start" | "play_commit" | "play_stop" | "quota_block" | "episode_wall"
  | "signup" | "checkout_start" | "purchase" | "bot_hit";

export type TrackInput = {
  type: EventType; path?: string | null; titleId?: number | null; category?: string | null; value?: number | null;
  source?: { group: RefGroup; host: string | null; keyword: string | null; utm: Record<string, string> | null };
  /** Tanpa konteks pengunjung (mis. webhook pembayaran yang dikirim server gateway). */
  anonymous?: boolean;
};

/** Tanggal WIB (UTC+7) YYYY-MM-DD. Sengaja tidak diimpor dari play.ts agar tidak ada impor melingkar. */
const wibDay = (d = new Date()) => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10);

const SALT_KEY = "analytics.salt";
let saltCache: { day: string; salt: string } | null = null;

/** Garam harian: berganti tiap hari WIB dan garam lama dibuang, sehingga hash tidak bisa dihubungkan antarhari. */
async function dailySalt(): Promise<string> {
  const day = wibDay();
  if (saltCache?.day === day) return saltCache.salt;
  const s = schema.settings;
  const [row] = await db.select().from(s).where(eq(s.key, SALT_KEY)).limit(1);
  const cur = row?.value as { day?: string; salt?: string } | undefined;
  if (cur?.day === day && cur.salt) return (saltCache = { day, salt: cur.salt }).salt;
  const next = { day, salt: randomBytes(16).toString("hex") };
  await db.insert(s).values({ key: SALT_KEY, value: next }).onConflictDoUpdate({ target: s.key, set: { value: next } });
  saltCache = next;
  return next.salt;
}

export async function visitorHash(ip: string, ua: string): Promise<string> {
  return createHash("sha256").update(`${await dailySalt()}|${ip}|${ua}`).digest("hex").slice(0, 32);
}

export async function requestContext(): Promise<{ ip: string; ua: string }> {
  const h = await headers();
  return { ip: h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "unknown", ua: h.get("user-agent") ?? "" };
}

async function categoryOf(titleId: number): Promise<string | null> {
  const [t] = await db.select({ c: schema.titles.category }).from(schema.titles).where(eq(schema.titles.id, titleId)).limit(1);
  return t?.c ?? null;
}

/** Catat satu kejadian. Kejadian dari bot diabaikan (bot dihitung terpisah lewat `trackBot`). */
export async function track(e: TrackInput, ctx?: { ip: string; ua: string }): Promise<void> {
  try {
    let visitor: string | null = null, device: string | null = null;
    if (!e.anonymous) {
      const c = ctx ?? await requestContext();
      if (botName(c.ua)) return;
      visitor = await visitorHash(c.ip, c.ua);
      device = deviceOf(c.ua);
    }
    const category = e.category ?? (e.titleId ? await categoryOf(e.titleId) : null);
    await db.insert(schema.analyticsEvents).values({
      type: e.type, path: e.path ?? null, titleId: e.titleId ?? null, category, visitorHash: visitor, device,
      referrerGroup: e.source?.group ?? null, referrerHost: e.source?.host ?? null, keyword: e.source?.keyword ?? null,
      utm: e.source?.utm ?? null, value: e.value ?? null,
    });
  } catch (err) {
    console.warn("[analytics] gagal mencatat", e.type, (err as Error).message);
  }
}

/** Kunjungan crawler ke halaman publik (dari proxy). Dihitung terpisah dari pengunjung manusia. */
export async function trackBot(bot: string, path: string): Promise<void> {
  try {
    await db.insert(schema.analyticsEvents).values({ type: "bot_hit", path: path.slice(0, 200), isBot: true, bot });
  } catch (err) {
    console.warn("[analytics] gagal mencatat bot", (err as Error).message);
  }
}

/* ---------- Agregasi ---------- */

const AGG_KEY = "analytics.aggregated_through";
const RETENTION_DAYS = 90;
/** Batas baris per dimensi per hari, agar tabel agregat tidak membengkak (mis. path unik). */
const TOP = 300;

/** Hitung ulang semua metrik satu hari (WIB) dari kejadian mentah. Idempoten. */
export async function aggregateDay(day: string): Promise<void> {
  const ev = sql`(select * from analytics_events where (at at time zone 'Asia/Jakarta')::date = ${day}::date) e`;
  const human = sql`not e.is_bot`;
  const q = (metric: string, dim: ReturnType<typeof sql>, value: ReturnType<typeof sql>, where: ReturnType<typeof sql>, top = false) => sql`
    insert into analytics_daily(day, metric, dimension, value)
    select ${day}::date, ${metric}, d, v from (
      select coalesce((${dim})::text, '') d, ${value} v from ${ev} where ${where} group by 1
    ) x where v > 0 ${top ? sql`order by v desc limit ${TOP}` : sql``}`;
  const none = sql`''`;
  const pv = sql`${human} and e.type = 'pageview'`;
  const entry = sql`${pv} and e.referrer_group is not null and e.referrer_group <> 'internal'`;
  const n = sql`count(*)`, uniq = sql`count(distinct e.visitor_hash)`;

  await db.transaction(async (tx) => {
    await tx.execute(sql`delete from analytics_daily where day = ${day}::date`);
    for (const stmt of [
      q("visitors", none, uniq, sql`${human} and e.visitor_hash is not null and e.type <> 'purchase'`),
      q("pageviews", none, n, pv),
      q("source", sql`e.referrer_group`, uniq, entry),
      q("referrer", sql`e.referrer_host`, n, sql`${entry} and e.referrer_host is not null`, true),
      q("keyword", sql`e.keyword`, n, sql`${entry} and e.keyword is not null`, true),
      q("utm_source", sql`e.utm->>'utm_source'`, n, sql`${entry} and e.utm ? 'utm_source'`, true),
      q("utm_campaign", sql`e.utm->>'utm_campaign'`, n, sql`${entry} and e.utm ? 'utm_campaign'`, true),
      q("path", sql`e.path`, n, sql`${pv} and e.path is not null`, true),
      q("title_view", sql`e.title_id`, n, sql`${pv} and e.title_id is not null`, true),
      q("category_view", sql`e.category`, n, sql`${pv} and e.category is not null`),
      q("device", sql`e.device`, uniq, sql`${human} and e.device is not null`),
      q("hour", sql`extract(hour from e.at at time zone 'Asia/Jakarta')::int`, n, pv),
      q("plays", none, n, sql`e.type = 'play_start'`),
      q("play_commits", none, n, sql`e.type = 'play_commit'`),
      q("title_play", sql`e.title_id`, n, sql`e.type = 'play_start' and e.title_id is not null`, true),
      q("category_play", sql`e.category`, n, sql`e.type = 'play_start' and e.category is not null`),
      q("signups", none, n, sql`e.type = 'signup'`),
      q("quota_block", none, n, sql`e.type = 'quota_block'`),
      q("quota_block_visitors", none, uniq, sql`e.type = 'quota_block'`),
      q("title_quota_block", sql`e.title_id`, n, sql`e.type = 'quota_block' and e.title_id is not null`, true),
      q("episode_wall", none, n, sql`e.type = 'episode_wall'`),
      q("upgrade_click", none, n, sql`e.type = 'upgrade_click'`),
      q("checkout_visitors", none, uniq, sql`e.type = 'checkout_start'`),
      q("checkouts", none, n, sql`e.type = 'checkout_start'`),
      q("purchases", none, n, sql`e.type = 'purchase'`),
      q("revenue", none, sql`coalesce(sum(e.value), 0)`, sql`e.type = 'purchase'`),
      q("bot", sql`e.bot`, n, sql`e.is_bot`),
    ]) await tx.execute(stmt);
    // Jam tonton diambil dari sesi putar (lebih akurat daripada kejadian berhenti yang bisa tidak terkirim).
    await tx.execute(sql`
      insert into analytics_daily(day, metric, dimension, value)
      select ${day}::date, 'watch_seconds', '', coalesce(sum(watched_seconds), 0) from play_sessions where day = ${day}::date
      having coalesce(sum(watched_seconds), 0) > 0`);
  });
}

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);

/** Agregasi semua hari yang belum selesai sampai hari ini, lalu hapus kejadian mentah yang lebih dari 90 hari. */
export async function runAggregation(): Promise<void> {
  const today = wibDay();
  const s = schema.settings;
  const [row] = await db.select().from(s).where(eq(s.key, AGG_KEY)).limit(1);
  let from = typeof row?.value === "string" ? addDays(row.value, 1) : null;
  if (!from) {
    const [first] = await db.execute<{ d: string | null }>(sql`select min((at at time zone 'Asia/Jakarta')::date)::text d from analytics_events`);
    from = first?.d ?? today;
  }
  // Hari kemarin selalu dihitung ulang: kejadian di sekitar tengah malam bisa tercatat sedikit terlambat.
  const yesterday = addDays(today, -1);
  if (from > yesterday) from = yesterday;
  for (let d = from; d <= today; d = addDays(d, 1)) await aggregateDay(d);
  await db.insert(s).values({ key: AGG_KEY, value: yesterday }).onConflictDoUpdate({ target: s.key, set: { value: yesterday } });
  await db.execute(sql`delete from user_page_views where started_at < now() - make_interval(days => ${RETENTION_DAYS})`);
  await db.execute(sql`delete from analytics_events where at < now() - make_interval(days => ${RETENTION_DAYS})`);
}

/* ---------- Bacaan untuk dashboard ---------- */

export type Totals = Record<string, number>;

/** Jumlah per metrik (dimensi kosong) dalam rentang hari [from, to]. */
export async function totals(from: string, to: string): Promise<Totals> {
  const rows = await db.execute<{ metric: string; v: string }>(sql`
    select metric, sum(value)::text v from analytics_daily where day between ${from}::date and ${to}::date and dimension = '' group by metric`);
  return Object.fromEntries(rows.map((r) => [r.metric, Number(r.v)]));
}

/** Rincian satu metrik per dimensi, diurutkan dari terbesar. */
export async function breakdown(metric: string, from: string, to: string, limit = 10): Promise<[string, number][]> {
  const rows = await db.execute<{ d: string; v: string }>(sql`
    select dimension d, sum(value)::text v from analytics_daily
    where metric = ${metric} and day between ${from}::date and ${to}::date and dimension <> ''
    group by dimension order by sum(value) desc limit ${limit}`);
  return rows.map((r) => [r.d, Number(r.v)]);
}

/** Deret harian untuk beberapa metrik (dimensi kosong). Hari tanpa data bernilai 0. */
export async function series(metrics: string[], from: string, to: string): Promise<{ days: string[]; values: Record<string, number[]> }> {
  const rows = await db.execute<{ day: string; metric: string; v: string }>(sql`
    select day::text, metric, sum(value)::text v from analytics_daily
    where day between ${from}::date and ${to}::date and dimension = '' and metric in ${sql.raw(`(${metrics.map((m) => `'${m.replace(/[^a-z_]/g, "")}'`).join(",")})`)}
    group by day, metric`);
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const idx = new Map(days.map((d, i) => [d, i]));
  const values = Object.fromEntries(metrics.map((m) => [m, days.map(() => 0)]));
  for (const r of rows) { const i = idx.get(r.day); if (i !== undefined && values[r.metric]) values[r.metric][i] = Number(r.v); }
  return { days, values };
}

export { addDays };
