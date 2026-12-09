import type { NextFetchEvent, NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { botName } from "@/lib/analytics-core";

/* Hitung kunjungan crawler ke halaman publik (PRD 10.3). Sebagian besar bot tidak menjalankan JavaScript,
   jadi tidak terlihat oleh skrip analitik. Untuk pengunjung manusia proxy ini tidak melakukan apa-apa. */
export function proxy(req: NextRequest, event: NextFetchEvent) {
  if (req.method === "GET") {
    const bot = botName(req.headers.get("user-agent") ?? "");
    if (bot) event.waitUntil(import("@/lib/analytics").then((m) => m.trackBot(bot, req.nextUrl.pathname)).catch(() => {}));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next|dashboard|poster|v/|.*\\.[a-z0-9]+$).*)"],
};
