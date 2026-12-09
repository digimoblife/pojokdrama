import "server-only";
import * as webpush from "web-push";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { SITE_URL } from "./config";

let ready: boolean | null = null;
function setup(): boolean {
  if (ready !== null) return ready;
  const pub = process.env.VAPID_PUBLIC_KEY, prv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !prv) return (ready = false);
  try { // Subjek VAPID wajib https: atau mailto:. Di pengembangan (http) pakai alamat situs produksi.
    webpush.setVapidDetails(SITE_URL.startsWith("https://") ? SITE_URL : "https://pojokdrama.com", pub, prv); ready = true; } catch { ready = false; }
  return ready;
}

export const pushEnabled = () => setup();
export const vapidPublicKey = () => (setup() ? process.env.VAPID_PUBLIC_KEY! : null);

export type PushPayload = { title: string; body: string; url: string; tag?: string };

/** Kirim ke semua perangkat milik pengguna. Gagal tidak boleh mengganggu alur utama; langganan yang sudah mati dihapus. */
export async function sendPushToUser(userId: number, payload: PushPayload): Promise<number> {
  if (!setup()) return 0;
  const s = schema.pushSubscriptions;
  const subs = await db.select().from(s).where(eq(s.userId, userId));
  let sent = 0;
  await Promise.all(subs.map(async (sub) => {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), { TTL: 86400 });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.delete(s).where(eq(s.id, sub.id)).catch(() => {});
    }
  }));
  return sent;
}
