import { internalKey, safeEqual } from "@/lib/secrets";
import { resolveVideo } from "@/lib/play";

/** Dipanggil nginx lewat auth_request (Lampiran A PRD). Tidak untuk publik:
    nginx menambahkan X-Internal-Key, dan lokasi ini sebaiknya juga hanya didengar di localhost. */
export async function GET(req: Request) {
  const key = req.headers.get("x-internal-key") ?? "";
  if (!safeEqual(key, internalKey())) return new Response(null, { status: 404 });
  const uri = req.headers.get("x-original-uri") ?? "";
  const url = await resolveVideo(uri);
  if (!url) return new Response(null, { status: 403 });
  return new Response(null, { status: 200, headers: { "x-origin-url": url, "cache-control": "no-store" } });
}
