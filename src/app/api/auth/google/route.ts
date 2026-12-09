import { cookies } from "next/headers";
import { googleConfigured, OAUTH_COOKIE, OAUTH_PATH, startFlow } from "@/lib/google";

const safeNext = (s: string | null) => (s && s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\") && s.length < 300 ? s : "/");

export async function GET(req: Request) {
  const next = safeNext(new URL(req.url).searchParams.get("next"));
  if (!googleConfigured()) {
    return Response.redirect(new URL(`/masuk?err=${encodeURIComponent("Login Google belum diaktifkan.")}`, req.url), 303);
  }
  const { url, cookie } = startFlow(next);
  // SameSite=Lax: cookie ikut terkirim saat Google mengarahkan kembali (navigasi GET tingkat atas).
  (await cookies()).set(OAUTH_COOKIE, cookie, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: OAUTH_PATH, maxAge: 600,
  });
  return new Response(null, { status: 303, headers: { location: url, "cache-control": "no-store" } });
}
