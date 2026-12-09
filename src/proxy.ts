import type { NextFetchEvent, NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { botName } from "@/lib/analytics-core";
import { SITE_URL } from "@/lib/config";

const TITLE_PATH = /^\/(series|film)\/([^/]+)$/;

/* Hitung kunjungan crawler ke halaman publik (PRD 10.3). Sebagian besar bot tidak menjalankan JavaScript,
   jadi tidak terlihat oleh skrip analitik. Untuk pengunjung manusia proxy ini tidak melakukan apa-apa,
   kecuali slug judul lama yang sudah dialihkan (judul ganda yang digabung): dibalas 301 ke slug baru. */
export async function proxy(req: NextRequest, event: NextFetchEvent) {
  const m = TITLE_PATH.exec(req.nextUrl.pathname);
  if (m && (req.method === "GET" || req.method === "HEAD")) {
    let slug = m[2];
    try { slug = decodeURIComponent(slug); } catch {}
    const { redirectTarget } = await import("@/lib/title-redirects");
    const to = await redirectTarget(slug);
    // Alamat mutlak dari SITE_URL (bukan host internal 127.0.0.1); query (?ep=3) ikut dibawa.
    if (to && to !== req.nextUrl.pathname) return NextResponse.redirect(new URL(to + req.nextUrl.search, SITE_URL), 301);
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
