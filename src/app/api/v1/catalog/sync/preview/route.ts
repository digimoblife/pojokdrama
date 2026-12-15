import { authorize, ipOf, readJson } from "@/lib/catalog-api/guard";
import { fail, ok } from "@/lib/catalog-api/http";
import { previewSync } from "@/lib/catalog-api/service";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const tok = await authorize(req, "catalog:preview");
    return ok(await previewSync(await readJson(req), { tokenId: tok.id, ip: ipOf(req) }));
  } catch (e) { return fail(e); }
}
