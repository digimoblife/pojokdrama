/* Dijalankan sekali saat server Next.js mulai. Pekerjaan latar belakang berjalan di dalam proses
   (satu instance aplikasi, jadi tidak perlu worker terpisah): antrean unduh poster dan agregasi analitik. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { runPosterQueue } = await import("./lib/posters");
  const run = () => { runPosterQueue().catch(() => {}); };
  setTimeout(run, 10_000).unref();
  setInterval(run, 5 * 60_000).unref();

  // Analitik (PRD 10.3): agregat harian tiap jam, lalu hapus kejadian mentah yang lebih dari 90 hari.
  const { runAggregation } = await import("./lib/analytics");
  const agg = () => { runAggregation().catch((e) => console.warn("[analytics] agregasi gagal", (e as Error).message)); };
  setTimeout(agg, 30_000).unref();
  setInterval(agg, 60 * 60_000).unref();
}
