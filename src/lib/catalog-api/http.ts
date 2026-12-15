export type ErrCode = "UNAUTHORIZED" | "FORBIDDEN" | "VALIDATION_ERROR" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "IDEMPOTENCY_CONFLICT" | "INTERNAL";
const STATUS: Record<ErrCode, number> = { UNAUTHORIZED: 401, FORBIDDEN: 403, VALIDATION_ERROR: 422, NOT_FOUND: 404, CONFLICT: 409, RATE_LIMITED: 429, IDEMPOTENCY_CONFLICT: 409, INTERNAL: 500 };

export class ApiError extends Error {
  constructor(public code: ErrCode, message: string, public details?: { path?: string; message: string }[], public headers?: Record<string, string>) { super(message); }
  get status() { return STATUS[this.code]; }
}

export const ok = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export function fail(e: unknown): Response {
  if (e instanceof ApiError) {
    return Response.json({ error: { code: e.code, message: e.message, ...(e.details ? { details: e.details } : {}) } }, { status: e.status, headers: { "cache-control": "no-store", ...(e.headers ?? {}) } });
  }
  console.error("[api/v1]", e);
  return Response.json({ error: { code: "INTERNAL", message: "Terjadi kesalahan di server" } }, { status: 500, headers: { "cache-control": "no-store" } });
}
