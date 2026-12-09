import { searchSuggest, toMini } from "@/lib/titles";

/** Saran pencarian untuk kotak cari (dipanggil setelah jeda mengetik). */
export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 60);
  if (q.length < 2) return Response.json({ items: [] });
  const items = (await searchSuggest(q)).map((t) => toMini(t));
  return Response.json({ items }, { headers: { "cache-control": "public, max-age=60" } });
}
