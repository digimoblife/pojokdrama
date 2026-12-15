import { ok } from "@/lib/catalog-api/http";

export const dynamic = "force-dynamic";

export function GET() {
  return ok({ ok: true, service: "pojok-drama-catalog-api", version: "1.0.0" });
}
