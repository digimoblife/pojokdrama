import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { isNewBuyer } from "./orders";
import { normalizePopup, popupPayload, popupShown, type PopupConfig, type PopupPayload } from "./popup-core";

const KEY = "popup";

export async function getPopup(): Promise<PopupConfig> {
  const [r] = await db.select().from(schema.settings).where(eq(schema.settings.key, KEY)).limit(1);
  return normalizePopup(r?.value);
}

export async function savePopupConfig(c: PopupConfig) {
  await db.insert(schema.settings).values({ key: KEY, value: c }).onConflictDoUpdate({ target: schema.settings.key, set: { value: c } });
}

/** Popup untuk satu pengunjung (userId null = tamu), atau null bila tidak perlu ditampilkan. */
export async function popupFor(user: { id: number; premium: boolean } | null): Promise<PopupPayload | null> {
  const c = await getPopup();
  if (!c.enabled || !c.image) return null;
  const newBuyer = c.audience === "new" ? (user ? await isNewBuyer(user.id) : true) : true;
  return popupShown(c, { premium: !!user?.premium, newBuyer }) ? popupPayload(c) : null;
}
