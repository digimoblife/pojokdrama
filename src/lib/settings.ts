import { db, schema } from "@/db";

/** Pengaturan yang dapat diubah admin. Nilai bawaan dipakai bila baris belum ada di tabel settings. */
export const SETTING_DEFAULTS = {
  "quota.guest_per_day": 1,
  "quota.free_per_day": 3,
  "quota.free_episodes_per_series": 3,
  "quota.commit_seconds": 120,
  "token.ttl_minutes": 240,
} as const;
export type SettingKey = keyof typeof SETTING_DEFAULTS;

export async function getSettings(): Promise<Record<SettingKey, number>> {
  const rows = await db.select().from(schema.settings);
  const out = { ...SETTING_DEFAULTS } as Record<SettingKey, number>;
  for (const r of rows) {
    if (r.key in out && typeof r.value === "number") out[r.key as SettingKey] = r.value;
  }
  return out;
}

export async function setSetting(key: SettingKey, value: number) {
  await db.insert(schema.settings).values({ key, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
}
