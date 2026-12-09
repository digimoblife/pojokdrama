import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Cred, Env } from "./poketo";
import { decryptSecret, encryptSecret } from "./secrets";

/* Konfigurasi pembayaran. Mode (Sandbox/Production) dan kunci diisi admin; kunci disimpan terenkripsi
   di tabel settings. Variabel lingkungan POKETO_* tetap dibaca sebagai cadangan bila form belum diisi. */
export type Mode = "sandbox" | "production";
export type Field = "apiKey" | "webhookSecret";
const MODE_KEY = "payment.mode";

export const envOf = (m: Mode): Env => (m === "production" ? "live" : "sandbox");
export const MODES: Mode[] = ["sandbox", "production"];

const META = {
  sandbox: { prefix: "sk_test_", envKey: "POKETO_SANDBOX_API_KEY", envSecret: "POKETO_SANDBOX_WEBHOOK_SECRET" },
  production: { prefix: "sk_live_", envKey: "POKETO_LIVE_API_KEY", envSecret: "POKETO_LIVE_WEBHOOK_SECRET" },
} as const;
export const apiKeyPrefix = (m: Mode) => META[m].prefix;
export const WEBHOOK_PREFIX = "whsec_";

const dbKey = (m: Mode, f: Field) => `payment.${m}.${f === "apiKey" ? "api_key" : "webhook_secret"}`;

async function setting(key: string): Promise<unknown> {
  const [r] = await db.select().from(schema.settings).where(eq(schema.settings.key, key)).limit(1);
  return r?.value;
}
async function upsert(key: string, value: unknown) {
  await db.insert(schema.settings).values({ key, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
}

export async function getPaymentMode(): Promise<Mode> {
  return (await setting(MODE_KEY)) === "production" ? "production" : "sandbox";
}
export const setPaymentMode = (mode: Mode) => upsert(MODE_KEY, mode);

export type Creds = Record<Mode, { apiKey: string | null; webhookSecret: string | null; source: Record<Field, "db" | "env" | null>; unreadable: boolean }>;

/** Semua kredensial sekaligus (satu query). Nilai database menang atas .env. */
export async function loadCreds(): Promise<Creds> {
  const keys = MODES.flatMap((m) => [dbKey(m, "apiKey"), dbKey(m, "webhookSecret")]);
  const rows = await db.select().from(schema.settings).where(inArray(schema.settings.key, keys));
  const stored = new Map(rows.map((r) => [r.key, r.value]));
  const out = {} as Creds;
  for (const m of MODES) {
    const one = (f: Field): { v: string | null; src: "db" | "env" | null; bad: boolean } => {
      const raw = stored.get(dbKey(m, f));
      if (typeof raw === "string" && raw) {
        const v = decryptSecret(raw);
        return v ? { v, src: "db", bad: false } : { v: null, src: null, bad: true };
      }
      const e = process.env[f === "apiKey" ? META[m].envKey : META[m].envSecret];
      return e ? { v: e, src: "env", bad: false } : { v: null, src: null, bad: false };
    };
    const a = one("apiKey"), w = one("webhookSecret");
    out[m] = { apiKey: a.v, webhookSecret: w.v, source: { apiKey: a.src, webhookSecret: w.src }, unreadable: a.bad || w.bad };
  }
  return out;
}

/** Alasan kredensial belum siap dipakai, atau null bila lengkap. */
export function problemOf(m: Mode, c: Creds): string | null {
  const x = c[m];
  if (x.unreadable) return "Kunci tersimpan tidak bisa dibaca (APP_SECRET berubah?). Isi ulang.";
  if (!x.apiKey) return "Kunci API belum diisi.";
  if (!x.apiKey.startsWith(META[m].prefix)) return `Kunci API ${m === "production" ? "Production" : "Sandbox"} harus diawali ${META[m].prefix}.`;
  if (!x.webhookSecret) return "Signing secret webhook belum diisi.";
  return null;
}

export async function credOf(m: Mode): Promise<Cred> {
  const c = await loadCreds(), p = problemOf(m, c);
  if (p) throw new Error(`Konfigurasi pembayaran ${m}: ${p}`);
  return { apiKey: c[m].apiKey! };
}

/** Secret webhook yang terkonfigurasi, dengan environment masing-masing. */
export async function webhookSecrets(): Promise<{ env: Env; secret: string }[]> {
  const c = await loadCreds();
  return MODES.flatMap((m) => (c[m].webhookSecret ? [{ env: envOf(m), secret: c[m].webhookSecret! }] : []));
}

/** Simpan (terenkripsi) atau hapus satu kredensial. */
export async function saveCred(m: Mode, f: Field, value: string | null) {
  if (value === null) await db.delete(schema.settings).where(eq(schema.settings.key, dbKey(m, f)));
  else await upsert(dbKey(m, f), encryptSecret(value));
}

/** Tampilan tersamar: hanya 4 karakter terakhir. */
export const mask = (v: string | null) => (v ? `${"•".repeat(8)}${v.slice(-4)}` : "");
