import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { currentSubject, json, sameOrigin } from "@/lib/api";
import { vapidPublicKey } from "@/lib/push";

/** Kunci publik VAPID untuk pendaftaran di browser (null bila push belum dikonfigurasi). */
export async function GET() {
  return json({ key: vapidPublicKey() });
}

const ENDPOINT = /^https:\/\/[^\s]{10,1000}$/;
const B64 = /^[A-Za-z0-9_-]{8,200}={0,2}$/;

/** Simpan langganan perangkat ini untuk akun yang login. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const { user } = await currentSubject(false);
  if (!user) return json({ error: "unauthorized" }, 401);
  const b = (await req.json().catch(() => null)) as { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | null;
  const endpoint = b?.endpoint ?? "", p256dh = b?.keys?.p256dh ?? "", auth = b?.keys?.auth ?? "";
  if (!ENDPOINT.test(endpoint) || !B64.test(p256dh) || !B64.test(auth)) return json({ error: "bad_request" }, 400);
  const s = schema.pushSubscriptions;
  const mine = await db.select({ id: s.id }).from(s).where(eq(s.userId, user.id));
  if (mine.length >= 10) await db.delete(s).where(eq(s.id, mine[0].id)); // batasi jumlah perangkat per akun
  await db.insert(s).values({ userId: user.id, endpoint, p256dh, auth })
    .onConflictDoUpdate({ target: s.endpoint, set: { userId: user.id, p256dh, auth } });
  return json({ ok: true });
}

/** Hapus langganan perangkat ini. */
export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const { user } = await currentSubject(false);
  if (!user) return json({ error: "unauthorized" }, 401);
  const b = (await req.json().catch(() => null)) as { endpoint?: string } | null;
  if (!b?.endpoint) return json({ error: "bad_request" }, 400);
  const s = schema.pushSubscriptions;
  await db.delete(s).where(and(eq(s.userId, user.id), eq(s.endpoint, b.endpoint)));
  return json({ ok: true });
}
