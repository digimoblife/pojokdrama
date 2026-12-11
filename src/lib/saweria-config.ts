import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { decryptSecret, encryptSecret } from "./secrets";

/* Pengaturan pembayaran Saweria dan pilihan gateway aktif. Stream key (kunci tanda tangan webhook) disimpan terenkripsi,
   username bukan rahasia. Nilai di tabel settings menang atas .env (SAWERIA_USERNAME, SAWERIA_STREAM_KEY). */

export type Provider = "poketo" | "saweria";
const K = { provider: "payment.provider", username: "payment.saweria.username", streamKey: "payment.saweria.stream_key" } as const;

async function read(keys: string[]): Promise<Map<string, unknown>> {
  const rows = await db.select().from(schema.settings).where(inArray(schema.settings.key, keys));
  return new Map(rows.map((r) => [r.key, r.value]));
}
async function upsert(key: string, value: unknown) {
  await db.insert(schema.settings).values({ key, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
}

export async function getProvider(): Promise<Provider> {
  return (await read([K.provider])).get(K.provider) === "saweria" ? "saweria" : "poketo";
}
export const setProvider = (p: Provider) => upsert(K.provider, p);

export type SaweriaCfg = { username: string | null; streamKey: string | null; keySource: "db" | "env" | null; unreadable: boolean };

export async function loadSaweria(): Promise<SaweriaCfg> {
  const m = await read([K.username, K.streamKey]);
  const u = m.get(K.username);
  const username = typeof u === "string" && u ? u : process.env.SAWERIA_USERNAME || null;
  const raw = m.get(K.streamKey);
  if (typeof raw === "string" && raw) {
    const v = decryptSecret(raw);
    return { username, streamKey: v, keySource: v ? "db" : null, unreadable: !v };
  }
  const e = process.env.SAWERIA_STREAM_KEY;
  return { username, streamKey: e || null, keySource: e ? "env" : null, unreadable: false };
}

export async function saveSaweriaUsername(v: string | null) {
  if (v === null) await db.delete(schema.settings).where(eq(schema.settings.key, K.username));
  else await upsert(K.username, v);
}
export async function saveSaweriaStreamKey(v: string | null) {
  if (v === null) await db.delete(schema.settings).where(eq(schema.settings.key, K.streamKey));
  else await upsert(K.streamKey, encryptSecret(v));
}
