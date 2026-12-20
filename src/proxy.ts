import type { NextFetchEvent, NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { botName } from "@/lib/analytics-core";
import { SITE_URL } from "@/lib/config";

const TITLE_PATH = /^\/(series|film)\/([^/]+)$/;
const HUB_PATH = /^\/(genre|tahun|drama-korea|drama-china)\/([^/]+)\/?$/;
const NOT_FOUND_PATH = "/_judul-tidak-ditemukan";

/** URL rewrite ke server ini sendiri. Di VPS (`next start -H 127.0.0.1` di belakang nginx), Next membangun
    req.url Proxy dengan host "localhost" tetapi membandingkan rewrite dengan origin router (127.0.0.1), jadi
    rewrite selalu dianggap ke server luar dan diproksi. Protokolnya ikut X-Forwarded-Proto dari nginx (https),
    padahal server ini hanya http: hasilnya 500 ("Failed to proxy https://localhost:3100/..."). Dengan alamat
    http eksplisit, proksi itu berjalan lewat http biasa; status 404 dan isi halaman ikut diteruskan. */
function internalUrl(path: string, req: NextRequest) {
  const port = process.env.NODE_ENV === "production" ? process.env.PORT : undefined;
  return port ? new URL(path, `http://${process.env.HOSTNAME || "127.0.0.1"}:${port}`) : new URL(path, req.url);
}

/* Hitung kunjungan crawler ke halaman publik (PRD 10.3). Sebagian besar bot tidak menjalankan JavaScript,
   jadi tidak terlihat oleh skrip analitik. Selain itu, halaman judul diperiksa sebelum dirender:
   slug lama (judul ganda yang digabung) dibalas 301 ke slug baru, slug yang tidak ada dibalas 404. */
export async function proxy(req: NextRequest, event: NextFetchEvent) {
  const m = TITLE_PATH.exec(req.nextUrl.pathname);
  if (m && (req.method === "GET" || req.method === "HEAD")) {
    let slug = m[2];
    try { slug = decodeURIComponent(slug); } catch {}
    const { resolveTitleRoute } = await import("@/lib/title-redirects");
    const r = await resolveTitleRoute(m[1] as "film" | "series", slug);
    // Alamat mutlak dari SITE_URL (bukan host internal 127.0.0.1); query (?ep=3) ikut dibawa.
    if (r.kind === "redirect" && r.to !== req.nextUrl.pathname) return NextResponse.redirect(new URL(r.to + req.nextUrl.search, SITE_URL), 301);
    // Judul tidak ada: arahkan ke path tanpa rute supaya app/not-found.tsx dirender dengan status 404 asli
    // (halaman judul sendiri sudah streaming, jadi notFound() di sana hanya bisa membalas 200 + noindex).
    if (r.kind === "missing") return NextResponse.rewrite(internalUrl(NOT_FOUND_PATH, req));
  }
  // Hub dengan genre/tahun/hub negara di luar daftar: 404 asli (alasan sama dengan judul di atas). Tanpa database.
  const h = HUB_PATH.exec(req.nextUrl.pathname);
  if (h && (req.method === "GET" || req.method === "HEAD")) {
    const { countryHub, genreBySlug, hubYears } = await import("@/lib/hubs");
    const ok = h[1] === "genre" ? !!genreBySlug(h[2])
      : h[1] === "tahun" ? /^\d{4}$/.test(h[2]) && hubYears().includes(Number(h[2]))
      : !!countryHub(h[1], h[2]);
    if (!ok) return NextResponse.rewrite(internalUrl(NOT_FOUND_PATH, req));
  }
  // Kategori lama /katalog?kategori=Drama%20Korea&... → /drama-korea?... (301, filter lain ikut). Tanpa database.
  if (req.nextUrl.pathname === "/katalog" && req.nextUrl.searchParams.has("kategori") && (req.method === "GET" || req.method === "HEAD")) {
    const { catalogHref, categorySlug } = await import("@/lib/category-url");
    const sp = req.nextUrl.searchParams;
    if (categorySlug(sp.get("kategori") ?? undefined)) {
      const v = (k: string) => sp.get(k) || undefined;
      const page = /^\d{1,4}$/.test(sp.get("page") ?? "") ? Number(sp.get("page")) : 1;
      const to = catalogHref({ kategori: v("kategori"), q: v("q"), tipe: v("tipe"), status: v("status"), tahun: v("tahun"), genre: v("genre") }, page);
      return NextResponse.redirect(new URL(to, SITE_URL), 301);
    }
  }
  if (req.method === "GET") {
    const bot = botName(req.headers.get("user-agent") ?? "");
    if (bot) event.waitUntil(import("@/lib/analytics").then((m) => m.trackBot(bot, req.nextUrl.pathname)).catch(() => {}));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next|dashboard|poster|v/|.*\\.[a-z0-9]+$).*)"],
};
