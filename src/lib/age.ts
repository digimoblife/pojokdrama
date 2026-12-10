/* Penjaga usia untuk kategori 18+. Pengunjung menyatakan dirinya 18 tahun ke atas lewat gerbang usia;
   pernyataan itu disimpan di cookie dan diperiksa di server (halaman, daftar, dan /api/play). */
import { cookies } from "next/headers";

export const ADULT_CATEGORY = "18+";
export const AGE_COOKIE = "pd_18";

export async function ageOk(): Promise<boolean> {
  return (await cookies()).get(AGE_COOKIE)?.value === "1";
}

/** Tujuan kembali setelah konfirmasi: hanya jalur di situs ini (cegah open redirect). */
export function safeNext(v: unknown): string {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") && !s.includes("\\") && s.length < 300 ? s : "/";
}
