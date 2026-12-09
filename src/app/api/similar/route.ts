import { similarTitles, toMini } from "@/lib/titles";

/** Judul mirip dengan judul yang terakhir ditonton (id dikirim dari penyimpanan lokal pengunjung). */
export async function GET(req: Request) {
  const id = Number(new URL(req.url).searchParams.get("title"));
  if (!Number.isInteger(id) || id < 1) return Response.json({ items: [] });
  const items = (await similarTitles(id, 14)).map((t) => toMini(t));
  return Response.json({ items }, { headers: { "cache-control": "public, max-age=300" } });
}
