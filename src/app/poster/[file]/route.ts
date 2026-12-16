import { readFile } from "node:fs/promises";
import path from "node:path";
import { POSTER_FILE, posterDir } from "@/lib/posters";
import { POPUP_FILE } from "@/lib/popup-core";

/* Menyajikan poster dari disk. Di produksi nginx melayani /poster/ langsung dari folder yang sama
   (deploy/nginx/site.conf); route ini cadangan dan untuk pengembangan. Nama berkas berisi hash, jadi aman di-cache lama. */
export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!POSTER_FILE.test(file) && !POPUP_FILE.test(file)) return new Response("Not found", { status: 404 });
  try {
    const buf = await readFile(path.join(posterDir(), file));
    return new Response(new Uint8Array(buf), {
      headers: { "content-type": "image/webp", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
