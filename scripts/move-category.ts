/* Pindahkan semua judul dari satu kategori ke kategori lain (sekali jalan).
   Pakai:  npx tsx scripts/move-category.ts --from Lainnya --to "Drama China"          (simulasi, tidak mengubah apa pun)
           npx tsx scripts/move-category.ts --from Lainnya --to "Drama China" --apply   (terapkan)
   Judul yang bentrok dengan judul lain di kategori tujuan (judul + tahun sama) dilewati.
   Pemeran yang terlanjur satu entri bertanda ";" dipecah per orang. Serial tidak dipindah ke kategori Film. */
import "dotenv/config";
import { and, eq } from "drizzle-orm";
import { db, schema } from "../src/db";
import { COUNTRY_BY_CATEGORY, splitCast } from "../src/lib/import";

const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : undefined; };
const from = arg("from"), to = arg("to"), apply = process.argv.includes("--apply");

async function main() {
  const cats = schema.CATEGORIES as readonly string[];
  if (!from || !to || !cats.includes(from) || !cats.includes(to) || from === to) throw new Error(`Isi --from dan --to dengan salah satu: ${cats.join(", ")}`);
  const T = schema.titles;
  const rows = await db.select().from(T).where(eq(T.category, from as schema.Category));
  console.log(`${apply ? "TERAPKAN" : "SIMULASI"}: ${rows.length} judul di "${from}" -> "${to}"`);
  let moved = 0, skipped = 0;
  for (const t of rows) {
    if (t.type === "series" && to.startsWith("Film ")) { console.log(`LEWATI (serial ke Film): ${t.title} (${t.year})`); skipped++; continue; }
    const [dup] = await db.select({ id: T.id }).from(T)
      .where(and(eq(T.title, t.title), eq(T.year, t.year), eq(T.category, to as schema.Category))).limit(1);
    if (dup) { console.log(`LEWATI (sudah ada di ${to}): ${t.title} (${t.year})`); skipped++; continue; }
    const cast = t.cast.flatMap((c) => (c.includes(";") ? splitCast(c) : [c]));
    console.log(`${apply ? "PINDAH" : "akan pindah"}: #${t.id} ${t.title} (${t.year}), status ${t.status}, ${t.type}, pemeran ${t.cast.length} -> ${cast.length}`);
    if (apply) {
      await db.update(T).set({ category: to as schema.Category, country: COUNTRY_BY_CATEGORY[to as schema.Category] ?? t.country, cast }).where(eq(T.id, t.id));
    }
    moved++;
  }
  console.log(`${apply ? "Dipindah" : "Akan dipindah"}: ${moved}, dilewati: ${skipped}`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
