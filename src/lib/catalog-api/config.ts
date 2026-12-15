import { eq } from "drizzle-orm";
import { db, schema } from "@/db";

/* Mode sinkronisasi (juga berfungsi sebagai kill switch):
   off     = semua endpoint sinkronisasi menolak (kill switch).
   shadow  = preview jalan; commit hanya mencatat keputusan, tidak menulis katalog.
   mapped  = commit menulis judul yang terpetakan/cocok persis; judul baru dibuat sebagai draft.
   full    = seperti mapped, dan judul baru yang lolos quality gate langsung terbit. */
export const MODES = ["off", "shadow", "mapped", "full"] as const;
export type Mode = (typeof MODES)[number];
const KEY = "catalog_api.mode";

export async function getMode(): Promise<Mode> {
  const [r] = await db.select().from(schema.settings).where(eq(schema.settings.key, KEY)).limit(1);
  return (MODES as readonly unknown[]).includes(r?.value) ? (r!.value as Mode) : "shadow";
}

export async function setMode(m: Mode) {
  await db.insert(schema.settings).values({ key: KEY, value: m }).onConflictDoUpdate({ target: schema.settings.key, set: { value: m } });
}
