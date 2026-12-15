import { limited, hit } from "@/lib/limiter";
import { ApiError } from "./http";
import { findToken, type ApiToken, type Scope } from "./tokens";

const MAX_BODY = 2 * 1024 * 1024;
const RATE_MAX = 60, RATE_WINDOW = 60_000;

export function ipOf(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
}

/** Periksa Bearer token, scope, dan batas laju (60 permintaan per menit per token). */
export async function authorize(req: Request, scope: Scope): Promise<ApiToken> {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "");
  // Percobaan dengan token salah dibatasi per IP agar token tidak bisa ditebak.
  const ipKey = `api:bad:${ipOf(req)}`;
  if (limited(ipKey, 20, 10 * 60_000)) throw new ApiError("RATE_LIMITED", "Terlalu banyak percobaan token salah", undefined, { "retry-after": "600" });
  const tok = m ? await findToken(m[1]) : null;
  if (!tok) { hit(ipKey, 10 * 60_000); throw new ApiError("UNAUTHORIZED", "Token tidak valid, dicabut, atau kedaluwarsa"); }
  if (!tok.scopes.includes(scope)) throw new ApiError("FORBIDDEN", `Token tidak punya scope ${scope}`);
  const key = `api:tok:${tok.id}`;
  if (limited(key, RATE_MAX, RATE_WINDOW)) throw new ApiError("RATE_LIMITED", "Batas laju terlampaui (60 permintaan per menit)", undefined, { "retry-after": "60" });
  hit(key, RATE_WINDOW);
  return tok;
}

export async function readJson(req: Request): Promise<unknown> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_BODY) throw new ApiError("VALIDATION_ERROR", "Body terlalu besar (maksimum 2 MB)");
  const text = await req.text();
  if (text.length > MAX_BODY) throw new ApiError("VALIDATION_ERROR", "Body terlalu besar (maksimum 2 MB)");
  try { return JSON.parse(text); } catch { throw new ApiError("VALIDATION_ERROR", "Body bukan JSON yang valid"); }
}
