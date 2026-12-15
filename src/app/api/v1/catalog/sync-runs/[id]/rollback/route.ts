import { authorize } from "@/lib/catalog-api/guard";
import { ApiError, fail, ok } from "@/lib/catalog-api/http";
import { afterWrite } from "@/lib/catalog-api/refresh";
import { rollbackRun } from "@/lib/catalog-api/sync";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    await authorize(req, "catalog:write");
    const { id } = await ctx.params;
    const r = await rollbackRun(id);
    if (!r.ok) throw new ApiError(r.code, r.message);
    afterWrite({ posters: 0 });
    return ok({ sync_run_id: id, status: "rolled_back", reverted: r.reverted });
  } catch (e) { return fail(e); }
}
