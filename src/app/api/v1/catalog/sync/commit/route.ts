import { authorize, ipOf, readJson } from "@/lib/catalog-api/guard";
import { ApiError, fail, ok } from "@/lib/catalog-api/http";
import { commitSync } from "@/lib/catalog-api/service";
import { afterWrite } from "@/lib/catalog-api/refresh";

export const dynamic = "force-dynamic";

/** Body: {"preview_id": "..."} atau payload sinkronisasi langsung. Header Idempotency-Key wajib. */
export async function POST(req: Request) {
  try {
    const tok = await authorize(req, "catalog:write");
    const key = req.headers.get("idempotency-key");
    if (!key) throw new ApiError("VALIDATION_ERROR", "Header Idempotency-Key wajib diisi");
    const body = await readJson(req);
    const previewId = body && typeof body === "object" && !Array.isArray(body) && typeof (body as { preview_id?: unknown }).preview_id === "string" ? (body as { preview_id: string }).preview_id : undefined;
    const r = await commitSync(previewId ? { previewId } : { payload: body }, key, { tokenId: tok.id, ip: ipOf(req) });
    if (r.wrote) afterWrite({ posters: r.posters });
    return ok(r.body);
  } catch (e) { return fail(e); }
}
