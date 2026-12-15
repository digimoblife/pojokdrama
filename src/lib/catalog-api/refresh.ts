import { revalidatePath } from "next/cache";
import { runPosterQueue } from "@/lib/posters";

/** Setelah commit: segarkan cache halaman (seperti jalur impor admin) dan mulai unduh poster di latar belakang. */
export function afterWrite(opts: { posters: number }) {
  revalidatePath("/", "layout");
  revalidatePath("/sitemap.xml");
  if (opts.posters) void runPosterQueue().catch(() => {});
}
