import { resolveVideo } from "@/lib/play";

/** HANYA untuk pengembangan lokal (tanpa nginx): meniru proxy nginx agar pemutar bisa diuji.
    Di produksi selalu 404; video dilayani nginx di VIDEO_BASE_URL. */
export async function GET(req: Request, ctx: { params: Promise<{ sid: string; file: string }> }) {
  if (process.env.NODE_ENV === "production") return new Response(null, { status: 404 });
  const { sid, file } = await ctx.params;
  const u = new URL(req.url);
  const origin = await resolveVideo(`/v/${sid}/${file}${u.search}`);
  if (!origin) return new Response(null, { status: 403 });
  const range = req.headers.get("range");
  const res = await fetch(origin, { headers: range ? { range } : {}, redirect: "manual", signal: req.signal });
  const h = new Headers();
  for (const k of ["content-type", "content-length", "content-range", "accept-ranges", "last-modified", "etag"]) {
    const v = res.headers.get(k);
    if (v) h.set(k, v);
  }
  h.set("cache-control", "private, no-store");
  return new Response(res.body, { status: res.status, headers: h });
}
