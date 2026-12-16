import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { currentSubject, json } from "@/lib/api";
import { quotaStatus } from "@/lib/play";
import { getSettings } from "@/lib/settings";
import { promoFor } from "@/lib/promo";
import { popupFor } from "@/lib/popup";

/** Status pengguna untuk navigasi dan pemutar. Halaman publik tetap bisa di-cache karena data ini diambil di klien. */
export async function GET(req: Request) {
  const { user, subject } = await currentSubject(false);
  const titleId = Number(new URL(req.url).searchParams.get("title"));
  let fav = false, ticketUnread = 0;
  if (user && Number.isInteger(titleId) && titleId > 0) {
    const f = schema.favorites;
    fav = (await db.select().from(f).where(and(eq(f.userId, user.id), eq(f.titleId, titleId))).limit(1)).length > 0;
  }
  if (user) {
    const tk = schema.tickets;
    [{ n: ticketUnread }] = await db.select({ n: sql<number>`count(*)::int` }).from(tk).where(and(eq(tk.userId, user.id), eq(tk.userUnread, true)));
  }
  const st = await getSettings();
  // Pengguna premium aktif tidak perlu melihat promo pembelian pertama.
  const promo = user?.premium.active ? null : await promoFor(user?.id ?? null);
  return json({
    user: user && { name: user.name, email: user.email, premium: user.premium.active, lifetime: user.premium.lifetime, premiumUntil: user.premium.endsAt },
    role: user ? (user.premium.active ? "premium" : "free") : "guest",
    quota: await quotaStatus(subject),
    freeEpisodes: st["quota.free_episodes_per_series"],
    freeQuota: st["quota.free_per_day"],
    fav,
    ticketUnread,
    promo,
    popup: await popupFor(user ? { id: user.id, premium: user.premium.active } : null),
  });
}
