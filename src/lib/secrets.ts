import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/** Rahasia dari lingkungan. Di produksi wajib diisi; di pengembangan memakai nilai lokal. */
function need(name: string, devFallback: string): string {
  const v = process.env[name];
  if (v && v.length >= 16) return v;
  if (process.env.NODE_ENV === "production") throw new Error(`${name} wajib diisi (minimal 16 karakter)`);
  return devFallback;
}

export const appSecret = () => need("APP_SECRET", "dev-only-app-secret-change-me");
/** Sama dengan rahasia di `secure_link_md5` nginx. */
export const videoSecret = () => need("VIDEO_SECRET", "dev-only-video-secret-change-me");
/** Kunci bersama nginx dan aplikasi untuk endpoint internal resolve. */
export const internalKey = () => need("INTERNAL_KEY", "dev-only-internal-key-change-me");

export function sign(value: string): string {
  return createHmac("sha256", appSecret()).update(value).digest("base64url").slice(0, 32);
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/* Enkripsi rahasia di database (kunci API gateway). AES-256-GCM, kunci diturunkan dari APP_SECRET.
   Mengganti APP_SECRET membuat nilai lama tidak terbaca, jadi kunci perlu diisi ulang. */
const encKey = () => createHash("sha256").update(`enc:${appSecret()}`).digest();

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", encKey(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `enc:v1:${Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64url")}`;
}

/** null bila format salah, atau APP_SECRET berubah. */
export function decryptSecret(stored: string): string | null {
  if (!stored.startsWith("enc:v1:")) return null;
  try {
    const raw = Buffer.from(stored.slice(7), "base64url");
    const d = createDecipheriv("aes-256-gcm", encKey(), raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
  } catch { return null; }
}
