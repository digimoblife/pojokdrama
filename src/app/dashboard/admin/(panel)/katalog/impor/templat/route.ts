import { requireAdmin } from "@/lib/admin-auth";
import { SAMPLE_ROWS, toCsv, toJson } from "@/lib/import";

export async function GET(req: Request) {
  await requireAdmin();
  const json = new URL(req.url).searchParams.get("f") === "json";
  return new Response(json ? toJson(SAMPLE_ROWS) : "﻿" + toCsv(SAMPLE_ROWS), {
    headers: {
      "content-type": json ? "application/json; charset=utf-8" : "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="templat-impor.${json ? "json" : "csv"}"`,
      "cache-control": "no-store",
    },
  });
}
