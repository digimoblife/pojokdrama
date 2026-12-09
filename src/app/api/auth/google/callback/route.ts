import { track } from "@/lib/analytics";
import { cookies } from "next/headers";
import { clientIp } from "@/lib/admin-auth";
import { exchangeCode, googleConfigured, linkGoogleUser, OAUTH_COOKIE, OAUTH_PATH, unpackFlow } from "@/lib/google";
import { hit, limited } from "@/lib/limiter";
import { startUserSession } from "@/lib/user-auth";
import { safeEqual } from "@/lib/secrets";

const DAY = 86400e3;

export async function GET(req: Request) {
  const u = new URL(req.url);
  const fail = (msg: string) => new Response(null, { status: 303, headers: { location: `/masuk?err=${encodeURIComponent(msg)}`, "cache-control": "no-store" } });
  const jar = await cookies();
  const flow = unpackFlow(jar.get(OAUTH_COOKIE)?.value);
  jar.set(OAUTH_COOKIE, "", { path: OAUTH_PATH, maxAge: 0 });

  if (!googleConfigured()) return fail("Login Google belum diaktifkan.");
  if (u.searchParams.get("error")) return fail("Masuk dengan Google dibatalkan.");
  const state = u.searchParams.get("state") ?? "", code = u.searchParams.get("code") ?? "";
  if (!flow || !state || !safeEqual(state, flow.s) || !code) return fail("Sesi masuk Google kedaluwarsa atau tidak valid. Coba lagi.");

  const ip = await clientIp();
  if (limited(`google:${ip}`, 30, 600e3)) return fail("Terlalu banyak percobaan. Coba lagi dalam 10 menit.");
  hit(`google:${ip}`, 600e3);

  const profile = await exchangeCode(code, flow);
  if (!profile) return fail("Gagal memverifikasi akun Google. Coba lagi.");
  const r = await linkGoogleUser(profile, !limited(`reg:${ip}`, 5, DAY));
  if ("error" in r) return fail(r.error);
  if (r.created) { hit(`reg:${ip}`, DAY); await track({ type: "signup", path: "/masuk" }); }
  await startUserSession(r.userId, ip);
  return new Response(null, { status: 303, headers: { location: flow.next, "cache-control": "no-store" } });
}
