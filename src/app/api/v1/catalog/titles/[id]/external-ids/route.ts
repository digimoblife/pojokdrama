import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getMode } from "@/lib/catalog-api/config";
import { authorize, readJson } from "@/lib/catalog-api/guard";
import { ApiError, fail, ok } from "@/lib/catalog-api/http";

export const dynamic = "force-dynamic";

/** Tautkan judul katalog ke source_slug sumber. Dipakai Muse setelah pasangan judulnya disetujui user. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    await authorize(req, "catalog:write");
    if ((await getMode()) === "off") throw new ApiError("FORBIDDEN", "Sinkronisasi dimatikan (kill switch aktif)");
    const id = parseInt((await ctx.params).id, 10);
    const b = (await readJson(req)) as { source?: unknown; source_slug?: unknown; source_url?: unknown };
    const source = typeof b?.source === "string" ? b.source.trim().toLowerCase() : "";
    const slug = typeof b?.source_slug === "string" ? b.source_slug.trim() : "";
    const url = typeof b?.source_url === "string" && b.source_url.trim() ? b.source_url.trim() : null;
    const details = [];
    if (!/^[a-z0-9_-]{1,40}$/.test(source)) details.push({ path: "source", message: "source wajib diisi" });
    if (!slug || slug.length > 200) details.push({ path: "source_slug", message: "source_slug wajib diisi" });
    if (details.length) throw new ApiError("VALIDATION_ERROR", "Payload tidak valid", details);
    const [t] = Number.isInteger(id) ? await db.select({ id: schema.titles.id }).from(schema.titles).where(eq(schema.titles.id, id)).limit(1) : [];
    if (!t) throw new ApiError("NOT_FOUND", "Judul tidak ditemukan");
    const [row] = await db.insert(schema.titleExternalIds).values({ titleId: id, source, sourceSlug: slug, sourceUrl: url, linkedBy: "manual" })
      .onConflictDoNothing().returning();
    if (!row) throw new ApiError("CONFLICT", `${source}:${slug} sudah dipetakan ke judul lain atau judul ini`);
    return ok({ title_id: id, source, source_slug: slug }, 201);
  } catch (e) { return fail(e); }
}
