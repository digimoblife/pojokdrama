/* Popup promo bergambar: aturan murni (tanpa database) agar mudah diuji. */

export type PopupAudience = "new" | "all";
export type PopupConfig = {
  enabled: boolean;
  /** URL publik gambar: "/poster/popup-<hash>.webp" (unggahan admin) atau berkas statis bawaan. */
  image: string;
  alt: string;
  /** Tujuan klik: path internal "/..." atau "https://...". Kosong = gambar tidak bisa diklik. */
  link: string;
  audience: PopupAudience;
  /** Jam sebelum popup muncul lagi setelah ditutup. */
  hours: number;
};
/** Yang dikirim ke browser lewat /api/me. `v` berubah saat gambar atau tujuan berganti, sehingga popup muncul lagi. */
export type PopupPayload = Pick<PopupConfig, "image" | "alt" | "link" | "hours"> & { v: string };

export const POPUP_FILE = /^popup-[a-f0-9]{12}\.webp$/;
export const POPUP_URL = /^\/poster\/(popup-[a-f0-9]{12}\.webp)$/;

export const POPUP_DEFAULT: PopupConfig = {
  enabled: true,
  image: "/promo-pengguna-baru.webp",
  alt: "Promo spesial pengguna baru PojokDrama: pilih paket Premium 30 hari, 90 hari, atau Lifetime. Lihat pilihan paket di pojokdrama.com",
  link: "/harga#pengguna-baru",
  audience: "new",
  hours: 24,
};

/** Tujuan klik yang aman. Mengembalikan teks bersih ("" = tanpa tautan) atau null bila tidak valid. */
export function parsePopupLink(raw: string): string | null {
  const s = raw.trim();
  if (!s) return "";
  if (s.length > 300 || /[\s\\<>"']/.test(s)) return null;
  if (s.startsWith("/")) return s.startsWith("//") ? null : s;
  try {
    const u = new URL(s);
    return u.protocol === "https:" && u.hostname.includes(".") ? u.toString() : null;
  } catch { return null; }
}

/** Gabungkan nilai tersimpan dengan bawaan, abaikan nilai yang rusak. */
export function normalizePopup(v: unknown): PopupConfig {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const d = POPUP_DEFAULT;
  const hours = typeof o.hours === "number" && o.hours >= 1 && o.hours <= 720 ? Math.round(o.hours) : d.hours;
  const link = typeof o.link === "string" ? parsePopupLink(o.link) : null;
  return {
    enabled: typeof o.enabled === "boolean" ? o.enabled : d.enabled,
    image: typeof o.image === "string" ? o.image : d.image,
    alt: typeof o.alt === "string" ? o.alt.slice(0, 200) : d.alt,
    link: link ?? (typeof o.link === "string" ? "" : d.link),
    audience: o.audience === "all" ? "all" : o.audience === "new" ? "new" : d.audience,
    hours,
  };
}

/** Versi pendek dari gambar dan tujuan; berubah bila salah satunya diganti. */
export function popupVersion(c: Pick<PopupConfig, "image" | "link">): string {
  let h = 5381;
  for (const ch of `${c.image}|${c.link}`) h = ((h * 33) ^ ch.codePointAt(0)!) >>> 0;
  return h.toString(36);
}

/** Apakah popup ditampilkan untuk pembeli ini? Premium aktif tidak pernah melihatnya. */
export function popupShown(c: PopupConfig, who: { premium: boolean; newBuyer: boolean }): boolean {
  if (!c.enabled || !c.image || who.premium) return false;
  return c.audience === "all" || who.newBuyer;
}

export const popupPayload = (c: PopupConfig): PopupPayload => ({ image: c.image, alt: c.alt, link: c.link, hours: c.hours, v: popupVersion(c) });
