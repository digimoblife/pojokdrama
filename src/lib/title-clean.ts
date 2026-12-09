/* Perapian judul dari berkas impor. Murni (tanpa database) agar bisa dipakai impor, skrip penggabung, dan tes.
   Sumber katalog sering menulis judul seperti "Drama Korea Voice (2017)". Bila disimpan apa adanya, judul itu
   dianggap judul baru (kunci impor: judul, tahun, kategori) dan slugnya menjadi drama-korea-voice-2017-2017,
   sehingga satu drama punya dua halaman. */
import { slugify } from "./slug";

// Awalan label kategori yang dibuang ("Drama Korea Voice" → "Voice"), boleh didahului "Nonton".
// "Running Man" dan "Variety Show" TIDAK termasuk: itu nama acara ("Running Man 345" harus tetap utuh).
const LABELS = ["Drama Korea", "Drama China", "Drama Jepang", "Drama Thailand", "Film Korea", "Film China", "Film Jepang", "Film Thailand", "Web Drama"];
const PREFIX = new RegExp(`^(?:nonton\\s+)?(?:${LABELS.join("|")})\\s*[:\\-–|]?\\s+`, "i");
// Akhiran yang dibuang: "Sub Indo" / "Subtitle Indonesia".
const SUFFIX_SUB = /\s*[-–|]?\s*(?:sub(?:title)?\s+indo(?:nesia)?)\s*$/i;

/** Rapikan judul dari sumber impor:
    - awalan label kategori dan "Nonton", akhiran "Sub Indo" dibuang
    - tahun dalam kurung di akhir yang sama dengan kolom Tahun dibuang: "Voice (2017)" → "Voice"
    - tahun tanpa kurung di akhir hanya dibuang bila judulnya jelas kotor (ada awalan kategori), karena
      tahun bisa bagian judul asli: "Who Are You School 2015" tetap utuh
    - apostrof yang hilang dipulihkan: "Yumi s Cells" → "Yumi's Cells" */
export function cleanTitle(raw: string, year: number): string {
  let t = raw.replace(/\s+/g, " ").trim();
  const orig = t;
  t = t.replace(SUFFIX_SUB, "").trim();
  const dirty = PREFIX.test(t) || t !== orig;
  const noPrefix = t.replace(PREFIX, "").trim();
  if (noPrefix) t = noPrefix;
  const y = String(year);
  const yearTail = new RegExp(dirty ? `\\s*(?:[-–|]\\s*)?(?:\\(${y}\\)|\\[${y}\\]|${y})\\s*$` : `\\s*(?:\\(${y}\\)|\\[${y}\\])\\s*$`);
  while (yearTail.test(t)) {
    const next = t.replace(yearTail, "").trim();
    if (!next) break;
    t = next;
  }
  t = t.replace(/\b([A-Za-z]{2,}) s\b(?=\s|$)/g, "$1's");
  // Penamaan episode Running Man diseragamkan: "Running Man 345" → "Running Man Episode 345" (kueri: "running man episode 345").
  t = t.replace(/^Running Man (?:Eps?\.?\s*)?(\d+)$/i, "Running Man Episode $1");
  return t || orig;
}

/** Slug dasar judul: slug judul + tahun, tanpa menulis tahun dua kali. */
export function titleSlug(title: string, year: number): string {
  const s = slugify(title) || "judul";
  return s === String(year) || s.endsWith(`-${year}`) ? s : `${s}-${year}`;
}
