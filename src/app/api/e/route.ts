import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { sameOrigin } from "@/lib/api";
import { requestContext, track } from "@/lib/analytics";
import { classifySource, cleanPath, pageOf } from "@/lib/analytics-core";
import { hit, limited } from "@/lib/limiter";

/* Penerima kejadian analitik first-party dari browser (PRD 10.3). Nama netral agar tidak mudah diblokir.
   Hanya kejadian browser yang diterima; kejadian lain (putar, daftar, bayar) dicatat langsung oleh server. */
const ok = () => new Response(null, { status: 204, headers: { "cache-control": "no-store" } });

export async function POST(req: Request) {
  if (!sameOrigin(req)) return ok();
  const ctx = await requestContext();
  const key = `e:${ctx.ip}`;
  if (limited(key, 120, 60e3)) return ok();
  hit(key, 60e3);

  const raw = await req.text().catch(() => "");
  if (raw.length > 4096) return ok();
  let b: { t?: unknown; p?: unknown; r?: unknown; q?: unknown } | null = null;
  try { b = JSON.parse(raw); } catch { return ok(); }
  const path = cleanPath(b?.p);
  if (!path || path.startsWith("/dashboard") || path.startsWith("/api")) return ok();

  if (b?.t === "upgrade_click") { await track({ type: "upgrade_click", path }, ctx); return ok(); }
  if (b?.t !== "pageview") return ok();

  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
  const source = classifySource(typeof b.r === "string" ? b.r.slice(0, 1000) : "", typeof b.q === "string" ? b.q.slice(0, 1000) : "", host.split(":")[0]);
  const page = pageOf(path);
  let titleId: number | null = null, category: string | null = null;
  if (page.slug) {
    const t = schema.titles;
    const [row] = await db.select({ id: t.id, c: t.category }).from(t).where(eq(t.slug, page.slug)).limit(1);
    if (row) { titleId = row.id; category = row.c; }
  }
  await track({ type: "pageview", path, titleId, category, source }, ctx);
  return ok();
}
