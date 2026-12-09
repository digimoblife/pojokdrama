import { revalidatePath } from "next/cache";
import { internalKey, safeEqual } from "@/lib/secrets";

/** Dipanggil proses aplikasi sendiri (antrean poster) lewat 127.0.0.1 agar halaman ISR seperti beranda
    langsung memuat poster baru. revalidatePath butuh konteks permintaan, jadi tidak bisa dipanggil
    langsung dari tugas latar belakang. Dari luar, /api/internal/ ditutup nginx. */
export async function POST(req: Request) {
  if (!safeEqual(req.headers.get("x-internal-key") ?? "", internalKey())) return new Response(null, { status: 404 });
  revalidatePath("/", "layout");
  revalidatePath("/sitemap.xml");
  return new Response(null, { status: 204 });
}
