import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { applySaweriaHook } from "@/lib/orders";
import { verifyHook } from "@/lib/saweria";
import { loadSaweria } from "@/lib/saweria-config";

/** Webhook resmi Saweria (cadangan polling). Tanda tangan HMAC dicek dengan stream key; donasi diproses sekali per id. */
export async function POST(req: Request) {
  const raw = await req.text();
  const { streamKey } = await loadSaweria();
  if (!streamKey) return Response.json({ error: "not_configured" }, { status: 503 });
  let ev;
  try {
    ev = verifyHook(raw, req.headers.get("saweria-callback-signature"), streamKey);
  } catch (e) {
    console.warn("[saweria] webhook ditolak:", (e as Error).message);
    return Response.json({ error: "invalid_signature" }, { status: 400 });
  }

  const w = schema.webhookLogs;
  await db.insert(w).values({ gateway: "saweria", eventId: ev.id, type: "donation", payload: raw, signatureOk: true }).onConflictDoNothing();
  const [log] = await db.select().from(w).where(and(eq(w.gateway, "saweria"), eq(w.eventId, ev.id))).limit(1);
  if (log.processedAt) return Response.json({ ok: true, duplicate: true });

  try {
    const result = await applySaweriaHook(ev);
    await db.update(w).set({ result, processedAt: new Date() }).where(eq(w.id, log.id));
  } catch (e) {
    console.error("[saweria] gagal memproses", ev.id, e);
    await db.update(w).set({ result: "error" }).where(eq(w.id, log.id));
    return Response.json({ error: "retry" }, { status: 500 });
  }
  return Response.json({ ok: true });
}
