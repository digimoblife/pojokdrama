import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { currentSubject, json } from "@/lib/api";
import { quotaStatus } from "@/lib/play";
import { getSettings } from "@/lib/settings";

/** Status pengguna untuk navigasi dan pemutar. Halaman publik tetap bisa di-cache karena data ini diambil di klien. */
export async function GET(req: Request) {
  const { user, subject } = await currentSubject(false);
  const titleId = Number(new URL(req.url).searchParams.get("title"));
  let fav = false;
  if (user && Number.isInteger(titleId) && titleId > 0) {
    const f = schema.favorites;
    fav = (await db.select().from(f).where(and(eq(f.userId, user.id), eq(f.titleId, titleId))).limit(1)).length > 0;
  }
  const st = await getSettings();
  return json({
    user: user && { name: user.name, email: user.email, premium: user.premium.active, lifetime: user.premium.lifetime, premiumUntil: user.premium.endsAt },
    role: user ? (user.premium.active ? "premium" : "free") : "guest",
    quota: await quotaStatus(subject),
    freeEpisodes: st["quota.free_episodes_per_series"],
    freeQuota: st["quota.free_per_day"],
    fav,
  });
}
