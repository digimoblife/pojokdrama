import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { sameOrigin } from "@/lib/api";
import { requestContext, track } from "@/lib/analytics";
import { classifySource, cleanPath, pageOf } from "@/lib/analytics-core";
import { hit, limited } from "@/lib/limiter";
import { getUser } from "@/lib/user-auth";
import { recordDuration, recordView, VIEW_ID } from "@/lib/user-activity";
import { deviceOf } from "@/lib/analytics-core";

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
  let b: { t?: unknown; p?: unknown; r?: unknown; q?: unknown; id?: unknown; s?: unknown } | null = null;
  try { b = JSON.parse(raw); } catch { return ok(); }
  // Lama halaman terlihat dari pengguna yang login; tamu diabaikan tanpa menyentuh database.
  if (b?.t === "dur") {
    if (typeof b.id !== "string" || !VIEW_ID.test(b.id)) return ok();
    const u = await getUser();
    if (u && u.role === "user") await recordDuration(u.id, b.id, Number(b.s)).catch(() => {});
    return ok();
  }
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
  if (typeof b.id === "string" && VIEW_ID.test(b.id)) {
    const u = await getUser();
    if (u && u.role === "user") {
      const ep = parseInt(new URLSearchParams(typeof b.q === "string" ? b.q.slice(0, 200) : "").get("ep") ?? "", 10);
      await recordView({ userId: u.id, viewId: b.id, path, titleId, episode: Number.isInteger(ep) && ep > 0 && ep < 100000 ? ep : null, device: deviceOf(ctx.ua) }).catch(() => {});
    }
  }
  return ok();
}
