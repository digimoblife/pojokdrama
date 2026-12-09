/* Seed data contoh untuk pengembangan: paket, pengaturan kuota, dan 32 judul dari prototipe.
   Aman dijalankan ulang (idempotent). Judul contoh memakai URL origin palsu (example.test). */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "../src/db";
import { slugify } from "../src/lib/slug";

type Proto = {
  id: number; t: string; type: "film" | "series"; cat: schema.Category; c: string; y: number;
  g: string[]; eps: number; rel: number; min?: number; st: string; h: number; fresh: number; s: string;
};

async function main() {
  const plans = [
    { code: "d1", name: "Premium 1 Hari", durationDays: 1, isLifetime: false, price: 5000, tag: null, sort: 1 },
    { code: "d7", name: "Premium 7 Hari", durationDays: 7, isLifetime: false, price: 15000, tag: null, sort: 2 },
    { code: "d30", name: "Premium 30 Hari", durationDays: 30, isLifetime: false, price: 39000, tag: "Terlaris", sort: 3 },
    { code: "d90", name: "Premium 90 Hari", durationDays: 90, isLifetime: false, price: 99000, tag: "Hemat", sort: 4 },
    { code: "lifetime", name: "Premium Lifetime", durationDays: null, isLifetime: true, price: 249000, tag: "Sekali bayar", sort: 5 },
  ];
  for (const p of plans) {
    await db.insert(schema.plans).values(p).onConflictDoUpdate({
      target: schema.plans.code, set: { name: p.name, durationDays: p.durationDays, isLifetime: p.isLifetime, tag: p.tag, sort: p.sort },
    });
  }

  const defaults: Record<string, unknown> = {
    "quota.guest_per_day": 1,
    "quota.free_per_day": 3,
    "quota.free_episodes_per_series": 3,
    "quota.commit_seconds": 120,
    "token.ttl_minutes": 240,
    "site.name": "PojokDrama",
  };
  for (const [key, value] of Object.entries(defaults)) {
    await db.insert(schema.settings).values({ key, value }).onConflictDoNothing();
  }

  // Produksi: `npm run db:seed -- --no-sample` hanya mengisi paket dan pengaturan, tanpa judul contoh.
  const sample = !process.argv.includes("--no-sample");
  const proto = sample ? (JSON.parse(readFileSync("db/prototype-titles.json", "utf8")) as Proto[]) : [];
  const now = Date.now();
  for (const [i, p] of proto.entries()) {
    const slug = `${slugify(p.t)}-${p.y}`;
    const ongoing = p.type === "series" && p.rel < p.eps;
    const publishedAt = new Date(now - (p.fresh ? i * 3600e3 * 5 : (30 + i) * 86400e3));
    const [row] = await db.insert(schema.titles).values({
      type: p.type, category: p.cat, slug, title: p.t, year: p.y, overview: p.s,
      posterHue: p.h, runtimeMinutes: p.type === "film" ? (p.min ?? null) : null,
      tags: p.g, country: p.c,
      seriesState: p.type === "series" ? (ongoing ? "ongoing" : "complete") : null,
      totalEpisodes: p.type === "series" ? p.eps : null,
      status: "published", publishedAt,
    }).onConflictDoUpdate({
      target: [schema.titles.title, schema.titles.year, schema.titles.category],
      set: { overview: p.s, tags: p.g, posterHue: p.h, status: "published" },
    }).returning({ id: schema.titles.id });

    if (p.type === "film") {
      for (const q of ["480", "720"] as const) {
        await db.insert(schema.mediaSources).values({
          titleId: row.id, quality: q, originUrl: `http://video.example.test/${slug}-${q}.mp4`,
        }).onConflictDoNothing();
      }
    } else {
      for (let n = 1; n <= p.rel; n++) {
        const [ep] = await db.insert(schema.episodes).values({ titleId: row.id, number: n })
          .onConflictDoUpdate({ target: [schema.episodes.titleId, schema.episodes.number], set: { number: n } })
          .returning({ id: schema.episodes.id });
        for (const q of ["480", "720"] as const) {
          await db.insert(schema.mediaSources).values({
            episodeId: ep.id, quality: q, originUrl: `http://video.example.test/${slug}-e${n}-${q}.mp4`,
          }).onConflictDoNothing();
        }
      }
    }
  }
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.titles).where(eq(schema.titles.status, "published"));
  console.log(`Seed selesai: ${n} judul terbit, ${plans.length} paket.`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
