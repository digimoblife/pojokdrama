import "server-only";
import { createHash } from "node:crypto";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { track } from "./analytics";
import { getSettings } from "./settings";
import { videoSecret } from "./secrets";
import type { User } from "./user-auth";

/* Aturan kuota, token, dan stream bersamaan (PRD 3 dan 5). */

const RELEASES_PER_DAY = 5;
const GUEST_PER_IP_PER_DAY = 10;
const HEARTBEAT_TIMEOUT_S = 90;

export type Subject = { type: "user" | "guest"; id: string; userId: number | null; premium: boolean; ipHash: string };
export type Quality = "480" | "720";

/** Tanggal WIB (UTC+7, tanpa DST) dalam format YYYY-MM-DD. */
export function wibDay(d = new Date()): string {
  return new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10);
}

export function ipHash(ip: string, ua: string): string {
  return createHash("sha256").update(`${ip}|${ua}`).digest("hex").slice(0, 32);
}

export function subjectOf(user: User | null, guest: string | null, iph: string): Subject {
  if (user) return { type: "user", id: String(user.id), userId: user.id, premium: user.premium.active, ipHash: iph };
  return { type: "guest", id: guest ?? "", userId: null, premium: false, ipHash: iph };
}

/** Batas harian berdasarkan peran. null = tanpa batas (premium). */
async function dailyLimit(s: Subject): Promise<number | null> {
  if (s.premium) return null;
  const st = await getSettings();
  return s.type === "user" ? st["quota.free_per_day"] : st["quota.guest_per_day"];
}

export async function quotaStatus(s: Subject): Promise<{ used: number; limit: number | null }> {
  const limit = await dailyLimit(s);
  if (limit === null || !s.id) return { used: 0, limit };
  const q = schema.dailyQuota;
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(q)
    .where(and(eq(q.subjectType, s.type), eq(q.subjectId, s.id), eq(q.day, wibDay()), ne(q.state, "released")));
  return { used: n, limit };
}

/** URL bertanda tangan yang divalidasi `secure_link` nginx:
    secure_link_md5 "$secure_link_expires$uri VIDEO_SECRET" (base64url md5, tanpa padding). */
export function signVideoPath(path: string, expires: number): string {
  const md5 = createHash("md5").update(`${expires}${path} ${videoSecret()}`).digest("base64url");
  return `${path}?md5=${md5}&expires=${expires}`;
}

export function videoBase(): string {
  const v = process.env.VIDEO_BASE_URL;
  if (!v && process.env.NODE_ENV === "production") throw new Error("VIDEO_BASE_URL wajib diisi di produksi (mis. https://v.pojokdrama.com)");
  return (v || "/api/dev-video").replace(/\/$/, "");
}

export type PlayError = "not_found" | "premium_quality" | "premium_episode" | "quota" | "ip_limit" | "no_guest" | "age_required";
export type PlayOk = {
  sessionId: number; playUrl: string; expiresAt: number; quality: Quality;
  quota: { used: number; limit: number | null }; resumeAt: number; commitSeconds: number;
};

export async function requestPlay(s: Subject, titleId: number, episode: number, quality: Quality, adultOk = false): Promise<{ error: PlayError } | PlayOk> {
  const st = await getSettings();
  const t = schema.titles, e = schema.episodes, m = schema.mediaSources;
  const [title] = await db.select({ id: t.id, type: t.type, category: t.category }).from(t).where(and(eq(t.id, titleId), eq(t.status, "published"))).limit(1);
  if (!title) return { error: "not_found" };
  if (title.category === "18+" && !adultOk) return { error: "age_required" };
  const epNo = title.type === "film" ? 0 : episode;

  let source: { id: number } | undefined;
  if (title.type === "film") {
    [source] = await db.select({ id: m.id }).from(m).where(and(eq(m.titleId, titleId), eq(m.quality, quality))).limit(1);
  } else {
    if (!(epNo >= 1)) return { error: "not_found" };
    [source] = await db.select({ id: m.id }).from(m).innerJoin(e, eq(e.id, m.episodeId))
      .where(and(eq(e.titleId, titleId), eq(e.number, epNo), eq(e.status, "ok"), eq(m.quality, quality))).limit(1);
  }
  if (!source) return { error: "not_found" };

  // Urutan pemeriksaan PRD 3.4: kualitas dan batas episode ditolak sebelum kuota dicadangkan.
  if (quality === "720" && !s.premium) return { error: "premium_quality" };
  if (title.type === "series" && !s.premium && epNo > st["quota.free_episodes_per_series"]) return { error: "premium_episode" };
  if (!s.id) return { error: "no_guest" };

  const day = wibDay();
  const mediaKey = `${titleId}:${epNo}`;
  const limit = s.premium ? null : (s.type === "user" ? st["quota.free_per_day"] : st["quota.guest_per_day"]);
  const ttl = st["token.ttl_minutes"] * 60;

  return db.transaction(async (tx) => {
    // Kunci per subjek supaya dua permintaan bersamaan tidak melewati batas kuota.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${s.type}:${s.id}`}))`);
    const q = schema.dailyQuota, ps = schema.playSessions;
    let used = 0;

    if (limit !== null) {
      const rows = await tx.select().from(q).where(and(eq(q.subjectType, s.type), eq(q.subjectId, s.id), eq(q.day, day)));
      const active = rows.filter((r) => r.state !== "released");
      used = active.length;
      const mine = rows.find((r) => r.mediaKey === mediaKey);
      // Menonton ulang media yang sama di hari yang sama tidak memakai kuota lagi.
      if (!mine || mine.state === "released") {
        if (used >= limit) return { error: "quota" as const };
        if (s.type === "guest") {
          const [{ n }] = await tx.select({ n: sql<number>`count(distinct ${ps.guestId} || ${ps.mediaKey})::int` }).from(ps)
            .where(and(eq(ps.ipHash, s.ipHash), eq(ps.day, day), sql`${ps.guestId} is not null`, ne(ps.quotaState, "released")));
          if (n >= GUEST_PER_IP_PER_DAY) return { error: "ip_limit" as const };
        }
        if (mine) await tx.update(q).set({ state: "reserved" }).where(eq(q.id, mine.id));
        else await tx.insert(q).values({ subjectType: s.type, subjectId: s.id, day, mediaKey, state: "reserved" });
        used++;
      }
    }

    // Satu stream aktif per akun / per tamu (PRD 3.5): cabut sesi lama.
    const owner = s.type === "user" ? eq(ps.userId, s.userId!) : eq(ps.guestId, s.id);
    await tx.update(ps).set({ revokedAt: new Date() }).where(and(owner, isNull(ps.revokedAt)));

    const [row] = await tx.insert(ps).values({
      userId: s.userId, guestId: s.type === "guest" ? s.id : null, titleId, episodeNumber: epNo || null, quality,
      sourceId: source.id, mediaKey, day, ipHash: s.ipHash, lastHeartbeatAt: new Date(),
      quotaState: limit === null ? "committed" : "reserved",
    }).returning({ id: ps.id });

    let resumeAt = 0;
    if (s.userId) {
      const h = schema.watchHistory;
      const [w] = await tx.select().from(h).where(and(eq(h.userId, s.userId), eq(h.titleId, titleId))).limit(1);
      if (w && w.episodeNumber === epNo) resumeAt = w.positionSeconds;
    }

    const expiresAt = Math.floor(Date.now() / 1000) + ttl;
    const path = `/v/${row.id}/${quality}.mp4`;
    return {
      sessionId: row.id, playUrl: `${videoBase()}${signVideoPath(path, expiresAt)}`, expiresAt, quality,
      quota: { used, limit }, resumeAt, commitSeconds: st["quota.commit_seconds"],
    };
  });
}

export type BeatResult = { status: "ok" | "revoked" | "not_found"; quota?: { used: number; limit: number | null }; committed?: boolean };

/** Heartbeat dari pemutar (PRD 3.2): komit setelah ambang, kembalikan bila berhenti lebih awal. */
export async function heartbeat(s: Subject, sessionId: number, watched: number, position: number, stopped: boolean): Promise<BeatResult> {
  const ps = schema.playSessions, q = schema.dailyQuota;
  const owner = s.type === "user" ? eq(ps.userId, s.userId ?? -1) : eq(ps.guestId, s.id);
  const [sess] = await db.select().from(ps).where(and(eq(ps.id, sessionId), owner)).limit(1);
  if (!sess) return { status: "not_found" };
  if (sess.revokedAt) return { status: "revoked" };

  const st = await getSettings();
  const commitAt = st["quota.commit_seconds"];
  const elapsed = (Date.now() - sess.startedAt.getTime()) / 1000;
  // Detik tonton tidak boleh melebihi waktu nyata sejak sesi dimulai (dengan sedikit kelonggaran).
  const w = Math.max(sess.watchedSeconds, Math.min(Math.floor(watched) || 0, Math.ceil(elapsed) + 5));
  let state = sess.quotaState;

  if (state === "reserved" && w >= commitAt) state = "committed";
  else if (state === "reserved" && stopped && w < commitAt && elapsed <= commitAt + 120) {
    const subj = s.type === "user" ? eq(ps.userId, s.userId!) : eq(ps.guestId, s.id);
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(ps)
      .where(and(subj, eq(ps.day, sess.day!), eq(ps.quotaState, "released")));
    if (n < RELEASES_PER_DAY) state = "released";
  }

  await db.update(ps).set({
    watchedSeconds: w, lastHeartbeatAt: new Date(), quotaState: state,
    ...(stopped ? { revokedAt: new Date() } : {}),
  }).where(eq(ps.id, sessionId));

  if (state !== sess.quotaState && sess.mediaKey && sess.day && !s.premium) {
    const where = and(eq(q.subjectType, s.type), eq(q.subjectId, s.id), eq(q.day, sess.day), eq(q.mediaKey, sess.mediaKey));
    if (state === "committed") await db.update(q).set({ state: "committed" }).where(where);
    // Hanya kembalikan kuota bila tidak ada sesi lain untuk media ini yang sudah terpakai.
    if (state === "released") {
      const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(ps)
        .where(and(eq(ps.mediaKey, sess.mediaKey), eq(ps.day, sess.day), s.type === "user" ? eq(ps.userId, s.userId!) : eq(ps.guestId, s.id), ne(ps.quotaState, "released")));
      if (n === 0) await db.update(q).set({ state: "released" }).where(where);
    }
  }

  if (s.userId && position >= 0) {
    const h = schema.watchHistory;
    await db.insert(h).values({ userId: s.userId, titleId: sess.titleId, episodeNumber: sess.episodeNumber ?? 0, positionSeconds: Math.floor(position) })
      .onConflictDoUpdate({ target: [h.userId, h.titleId], set: { episodeNumber: sess.episodeNumber ?? 0, positionSeconds: Math.floor(position), updatedAt: new Date() } });
  }

  if (sess.watchedSeconds < commitAt && w >= commitAt) await track({ type: "play_commit", titleId: sess.titleId });
  if (stopped) await track({ type: "play_stop", titleId: sess.titleId, value: w });

  return { status: "ok", committed: state === "committed", quota: await quotaStatus(s) };
}

/** Pemeriksaan untuk nginx auth_request dan proxy dev: kembalikan URL origin bila token dan sesi valid. */
export async function resolveVideo(uri: string): Promise<string | null> {
  const u = new URL(uri, "http://x");
  const mm = /^\/v\/(\d{1,12})\/(480|720)\.mp4$/.exec(u.pathname);
  const md5 = u.searchParams.get("md5") ?? "", exp = parseInt(u.searchParams.get("expires") ?? "", 10);
  if (!mm || !md5 || !(exp > Date.now() / 1000)) return null;
  const expected = signVideoPath(u.pathname, exp).split("md5=")[1].split("&")[0];
  if (expected !== md5) return null;
  const ps = schema.playSessions, m = schema.mediaSources;
  const [row] = await db.select({ url: m.originUrl, q: ps.quality, revoked: ps.revokedAt, beat: ps.lastHeartbeatAt })
    .from(ps).innerJoin(m, eq(m.id, ps.sourceId)).where(eq(ps.id, parseInt(mm[1], 10))).limit(1);
  if (!row || row.q !== mm[2] || row.revoked) return null;
  // Sesi tanpa heartbeat lama dianggap berakhir (PRD 3.5); beri kelonggaran untuk tab di latar belakang.
  if (row.beat && Date.now() - row.beat.getTime() > HEARTBEAT_TIMEOUT_S * 1000 * 20) return null;
  return row.url;
}
