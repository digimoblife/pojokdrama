/* Perapian judul dari berkas impor. Murni (tanpa database) agar bisa dipakai impor, skrip penggabung, dan tes.
   Sumber katalog sering menulis judul seperti "Drama Korea Voice (2017)". Bila disimpan apa adanya, judul itu
   dianggap judul baru (kunci impor: judul, tahun, kategori) dan slugnya menjadi drama-korea-voice-2017-2017,
   sehingga satu drama punya dua halaman. */
import { CATEGORIES } from "@/db/schema";
import { slugify } from "./slug";

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Awalan yang dibuang: nama kategori (Drama Korea, Film China, ...) dan kata "Nonton" di depannya.
const PREFIX = new RegExp(`^(?:nonton\\s+)?(?:${CATEGORIES.filter((c) => c !== "Lainnya").map(esc).join("|")})\\s*[:\\-–|]?\\s+`, "i");
// Akhiran yang dibuang: "Sub Indo" / "Subtitle Indonesia".
const SUFFIX_SUB = /\s*[-–|]?\s*(?:sub(?:title)?\s+indo(?:nesia)?)\s*$/i;

/** Rapikan judul: buang awalan kategori dan tahun di akhir judul yang sama dengan kolom Tahun.
    Tahun yang berbeda dari kolom Tahun dibiarkan (bisa bagian judul asli, misalnya remake). */
export function cleanTitle(raw: string, year: number): string {
  let t = raw.replace(/\s+/g, " ").trim();
  const orig = t;
  t = t.replace(SUFFIX_SUB, "").trim();
  const y = String(year);
  // "Judul (2017)", "Judul [2017]", "Judul - 2017", "Judul 2017", berulang: "Judul (2017) (2017)".
  const yearTail = new RegExp(`\\s*(?:[-–|]\\s*)?(?:\\(${y}\\)|\\[${y}\\]|${y})\\s*$`);
  while (yearTail.test(t)) {
    const next = t.replace(yearTail, "").trim();
    if (!next) break;
    t = next;
  }
  // Apostrof yang hilang di sumber data: "Yumi s Cells" → "Yumi's Cells" (huruf "s" berdiri sendiri setelah kata).
  t = t.replace(/\b([A-Za-z]{2,}) s\b(?=\s|$)/g, "$1's");
  const noPrefix = t.replace(PREFIX, "").trim();
  if (noPrefix) t = noPrefix;
  return t || orig;
}

/** Slug dasar judul: slug judul + tahun, tanpa menulis tahun dua kali. */
export function titleSlug(title: string, year: number): string {
  const s = slugify(title) || "judul";
  return s === String(year) || s.endsWith(`-${year}`) ? s : `${s}-${year}`;
}
