import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { authorize } from "@/lib/catalog-api/guard";
import { ApiError, fail, ok } from "@/lib/catalog-api/http";
import { serialize } from "@/lib/catalog-api/service";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    await authorize(req, "catalog:read");
    const { id } = await ctx.params;
    const [run] = await db.select().from(schema.syncRuns).where(eq(schema.syncRuns.id, id)).limit(1);
    if (!run) throw new ApiError("NOT_FOUND", "Sync run tidak ditemukan");
    return ok(serialize(run));
  } catch (e) { return fail(e); }
}
