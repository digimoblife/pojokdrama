import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { applyEvent } from "@/lib/orders";
import { webhookSecrets } from "@/lib/payment-config";
import { verifyWebhook } from "@/lib/poketo";

/** Webhook Poketo. Tanda tangan dicek pada body mentah; event diproses sekali (unik per event id). */
export async function POST(req: Request) {
  const raw = await req.text();
  let ev;
  try {
    ev = verifyWebhook(raw, req.headers.get("poketo-signature"), await webhookSecrets());
  } catch (e) {
    console.warn("[poketo] webhook ditolak:", (e as Error).message);
    return Response.json({ error: "invalid_signature" }, { status: 400 });
  }

  const w = schema.webhookLogs;
  const eventId = req.headers.get("poketo-event-id") ?? ev.id;
  await db.insert(w).values({ gateway: "poketo", eventId, type: ev.type, payload: raw, signatureOk: true }).onConflictDoNothing();
  const [log] = await db.select().from(w).where(and(eq(w.gateway, "poketo"), eq(w.eventId, eventId))).limit(1);
  if (log.processedAt) return Response.json({ ok: true, duplicate: true });

  try {
    const result = await applyEvent(ev);
    await db.update(w).set({ result, processedAt: new Date() }).where(eq(w.id, log.id));
  } catch (e) {
    console.error("[poketo] gagal memproses", eventId, e);
    await db.update(w).set({ result: "error" }).where(eq(w.id, log.id));
    return Response.json({ error: "retry" }, { status: 500 }); // Poketo mencoba ulang untuk 5xx
  }
  return Response.json({ ok: true });
}
