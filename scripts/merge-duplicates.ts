/* Gabungkan judul ganda dan rapikan judul/slug hasil impor lama (audit SEO, Fase 1).
   Pemakaian: npm run titles:merge            → uji coba, hanya menampilkan rencana (tidak mengubah apa pun)
              npm run titles:merge -- --apply → jalankan dalam satu transaksi
   Untuk tiap kelompok judul yang sama (tipe, tahun, judul rapi):
   - satu judul utama dipertahankan; episode, video, poster, sinopsis yang belum ada dipindah ke sana
   - favorit, riwayat tonton, dan tiket duplikat dipindah ke judul utama
   - duplikat disembunyikan (status hidden, tidak dihapus) dan slugnya dialihkan 301 ke judul utama
   - judul "Drama Korea Voice (2017)" dirapikan menjadi "Voice", slug ganda tahun diganti dengan pengalihan
   Laporan CSV ditulis ke storage/merge-duplicates-<waktu>.csv. Sebelum --apply di produksi, jalankan backup. */
import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { db, schema } from "../src/db";
import { planMerges, type MergePlan, type MergeRow } from "../src/lib/title-merge";

const APPLY = process.argv.includes("--apply");
const { titles, episodes, mediaSources, favorites, watchHistory, tickets, titleRedirects, auditLogs } = schema;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function loadRows(): Promise<MergeRow[]> {
  const eps = db.select({ titleId: episodes.titleId, n: sql<number>`count(*)::int`.as("n") }).from(episodes).groupBy(episodes.titleId).as("eps");
  const rows = await db.select({
    id: titles.id, type: titles.type, category: titles.category, title: titles.title, year: titles.year,
    slug: titles.slug, status: titles.status, episodes: sql<number>`coalesce(${eps.n}, 0)`.mapWith(Number),
  }).from(titles).leftJoin(eps, eq(eps.titleId, titles.id));
  // Duplikat yang sudah digabung sebelumnya (tersembunyi dan slugnya sudah dialihkan) dilewati, jadi skrip aman diulang.
  const merged = new Set((await db.select({ slug: titleRedirects.slug }).from(titleRedirects)).map((r) => r.slug));
  return rows.filter((r) => !(r.status === "hidden" && merged.has(r.slug)));
}

async function apply(tx: Tx, p: MergePlan) {
  const k = p.keeper;
  const [keeper] = await tx.select().from(titles).where(eq(titles.id, k.id));
  const patch: Partial<typeof titles.$inferInsert> = {};
  const fill = <K extends keyof typeof keeper>(key: K, v: (typeof keeper)[K]) => {
    const cur = (patch as Record<string, unknown>)[key as string] ?? keeper[key];
    const empty = cur == null || cur === "" || (Array.isArray(cur) && !cur.length);
    if (empty && v != null && v !== "" && !(Array.isArray(v) && !v.length)) (patch as Record<string, unknown>)[key as string] = v;
  };

  for (const d of p.dups) {
    const [dup] = await tx.select().from(titles).where(eq(titles.id, d.id));
    // Episode yang belum dimiliki judul utama dipindah utuh (sumber video dan riwayat ikut episodenya).
    const have = (await tx.select({ n: episodes.number }).from(episodes).where(eq(episodes.titleId, k.id))).map((e) => e.n);
    await tx.update(episodes).set({ titleId: k.id })
      .where(have.length ? and(eq(episodes.titleId, d.id), notInArray(episodes.number, have)) : eq(episodes.titleId, d.id));
    // Film: video kualitas yang belum ada di judul utama.
    const haveQ = (await tx.select({ q: mediaSources.quality }).from(mediaSources).where(eq(mediaSources.titleId, k.id))).map((m) => m.q);
    await tx.update(mediaSources).set({ titleId: k.id })
      .where(haveQ.length ? and(eq(mediaSources.titleId, d.id), notInArray(mediaSources.quality, haveQ)) : eq(mediaSources.titleId, d.id));

    fill("overview", dup.overview); fill("director", dup.director); fill("cast", dup.cast);
    fill("releaseDate", dup.releaseDate); fill("runtimeMinutes", dup.runtimeMinutes); fill("country", dup.country);
    if (!keeper.posterPath && !patch.posterPath && dup.posterPath) {
      Object.assign(patch, { posterPath: dup.posterPath, posterSourceUrl: dup.posterSourceUrl, posterCheckedAt: dup.posterCheckedAt, posterError: null });
    } else fill("posterSourceUrl", dup.posterSourceUrl);
    const tags = Array.from(new Set([...(patch.tags ?? keeper.tags), ...dup.tags]));
    if (tags.length !== keeper.tags.length) patch.tags = tags;

    await tx.execute(sql`insert into favorites (user_id, title_id, created_at)
      select user_id, ${k.id}, created_at from favorites where title_id = ${d.id} on conflict do nothing`);
    await tx.delete(favorites).where(eq(favorites.titleId, d.id));
    await tx.execute(sql`insert into watch_history (user_id, title_id, episode_number, position_seconds, updated_at)
      select user_id, ${k.id}, episode_number, position_seconds, updated_at from watch_history where title_id = ${d.id} on conflict do nothing`);
    await tx.delete(watchHistory).where(eq(watchHistory.titleId, d.id));
    await tx.update(tickets).set({ titleId: k.id }).where(eq(tickets.titleId, d.id));

    await tx.update(titleRedirects).set({ titleId: k.id }).where(eq(titleRedirects.titleId, d.id));
    await tx.insert(titleRedirects).values({ slug: d.slug, titleId: k.id }).onConflictDoUpdate({ target: titleRedirects.slug, set: { titleId: k.id } });
    await tx.update(titles).set({ status: "hidden" }).where(eq(titles.id, d.id));
  }

  if (keeper.type === "series") {
    const [{ max }] = await tx.select({ max: sql<number | null>`max(${episodes.number})` }).from(episodes).where(eq(episodes.titleId, k.id));
    if (max && max > (keeper.totalEpisodes ?? 0)) patch.totalEpisodes = max;
  }
  if (p.title !== keeper.title) patch.title = p.title;
  if (p.slug) {
    patch.slug = p.slug;
    await tx.insert(titleRedirects).values({ slug: keeper.slug, titleId: k.id }).onConflictDoUpdate({ target: titleRedirects.slug, set: { titleId: k.id } });
  }
  if (p.publish) Object.assign(patch, { status: "published", publishedAt: keeper.publishedAt ?? new Date() });
  // Slug baru tidak boleh tersisa sebagai pengalihan (akan mengarah ke dirinya sendiri).
  if (p.slug) await tx.delete(titleRedirects).where(eq(titleRedirects.slug, p.slug));
  if (Object.keys(patch).length) await tx.update(titles).set(patch).where(eq(titles.id, k.id));

  await tx.insert(auditLogs).values({
    action: "title.merge_duplicates", entity: "title", entityId: String(k.id),
    before: { title: keeper.title, slug: keeper.slug, dups: p.dups.map((d) => ({ id: d.id, slug: d.slug, title: d.title })) },
    after: { title: p.title, slug: p.slug ?? keeper.slug },
  });
}

async function main() {
  const rows = await loadRows();
  const plans = planMerges(rows);
  const dupCount = plans.reduce((n, p) => n + p.dups.length, 0);
  const renamed = plans.filter((p) => p.title !== p.keeper.title).length;
  const reslug = plans.filter((p) => p.slug).length;

  const csv = [["keeper_id", "judul_lama", "judul_baru", "slug_lama", "slug_baru", "duplikat_digabung", "catatan"].join(",")];
  const q = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
  for (const p of plans) {
    csv.push([p.keeper.id, q(p.keeper.title), q(p.title), p.keeper.slug, p.slug ?? p.keeper.slug,
      q(p.dups.map((d) => `#${d.id} ${d.slug} (${d.episodes} eps, ${d.status})`).join("; ")), q(p.notes.join("; "))].join(","));
    console.log(`#${p.keeper.id} ${p.keeper.slug}${p.slug ? ` → ${p.slug}` : ""}${p.title !== p.keeper.title ? `  judul: "${p.keeper.title}" → "${p.title}"` : ""}`);
    for (const d of p.dups) console.log(`    gabung #${d.id} ${d.slug} (${d.episodes} eps, ${d.status})`);
    for (const n of p.notes) console.log(`    catatan: ${n}`);
  }
  console.log(`\n${rows.length} judul diperiksa. ${plans.length} kelompok berubah: ${dupCount} duplikat digabung, ${renamed} judul dirapikan, ${reslug} slug diganti (slug lama dialihkan 301).`);

  mkdirSync("storage", { recursive: true });
  const file = `storage/merge-duplicates-${new Date().toISOString().replace(/[:.]/g, "-")}${APPLY ? "" : "-ujicoba"}.csv`;
  writeFileSync(file, csv.join("\n") + "\n");
  console.log(`Laporan: ${file}`);

  if (!APPLY) {
    console.log("\nUji coba saja, database tidak diubah. Jalankan dengan --apply untuk menerapkan (backup dulu).");
    process.exit(0);
  }
  if (!plans.length) process.exit(0);
  await db.transaction(async (tx) => { for (const p of plans) await apply(tx, p); });
  const hidden = plans.flatMap((p) => p.dups.map((d) => d.id));
  const left = hidden.length ? await db.select({ n: sql<number>`count(*)::int` }).from(titles).where(and(inArray(titles.id, hidden), eq(titles.status, "published"))) : [{ n: 0 }];
  console.log(`\nSelesai. Duplikat yang masih tayang: ${left[0].n}. Sitemap dan halaman ber-cache diperbarui sendiri dalam 5 menit sampai 1 jam.`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
