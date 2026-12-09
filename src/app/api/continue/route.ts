import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { currentSubject, json } from "@/lib/api";
import { posterSrc } from "@/lib/titles";

/** Riwayat tonton akun (lintas perangkat) untuk baris "Lanjutkan Menonton". Tamu memakai penyimpanan lokal saja. */
export async function GET() {
  const { user } = await currentSubject(false);
  if (!user) return json({ items: [] });
  const h = schema.watchHistory, t = schema.titles;
  const rows = await db.select({ h, t }).from(h).innerJoin(t, eq(t.id, h.titleId))
    .where(eq(h.userId, user.id)).orderBy(desc(h.updatedAt)).limit(12);
  return json({
    items: rows.filter((r) => r.t.status === "published").map((r) => ({
      id: r.t.id, slug: r.t.slug, type: r.t.type, title: r.t.title, poster: posterSrc(r.t.posterPath), hue: r.t.posterHue ?? (r.t.id * 47) % 360,
      ep: r.h.episodeNumber || 1, pos: r.h.positionSeconds, ts: r.h.updatedAt.getTime(),
    })),
  });
}
