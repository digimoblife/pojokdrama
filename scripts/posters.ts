/* Jalankan antrean unduh poster sekarang (biasanya berjalan otomatis tiap 5 menit di aplikasi).
   Pemakaian: npm run posters            → proses yang antre
              npm run posters -- --retry → antrekan ulang yang gagal lalu proses */
import "dotenv/config";
import { and, isNotNull } from "drizzle-orm";
import { db, schema } from "../src/db";
import { runPosterQueue } from "../src/lib/posters";

async function main() {
  const t = schema.titles;
  if (process.argv.includes("--retry")) {
    const r = await db.update(t).set({ posterCheckedAt: null, posterError: null })
      .where(and(isNotNull(t.posterSourceUrl), isNotNull(t.posterError))).returning({ id: t.id });
    console.log(`${r.length} poster gagal diantrekan ulang`);
  }
  const n = await runPosterQueue();
  const rows = await db.select({ id: t.id, title: t.title, error: t.posterError }).from(t).where(isNotNull(t.posterError));
  console.log(`${n} judul diproses, ${rows.length} gagal`);
  for (const r of rows.slice(0, 20)) console.log(`  #${r.id} ${r.title}: ${r.error}`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
