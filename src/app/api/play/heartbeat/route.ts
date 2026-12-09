import { currentSubject, json, sameOrigin } from "@/lib/api";
import { heartbeat } from "@/lib/play";

/** Heartbeat pemutar tiap 30 detik, dan saat berhenti (sendBeacon). 409 = sesi dicabut. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const b = JSON.parse(await req.text().catch(() => "null") || "null") as Record<string, unknown> | null;
  const id = Number(b?.sessionId);
  if (!Number.isInteger(id) || id < 1) return json({ error: "bad_request" }, 400);
  const { subject } = await currentSubject(false);
  if (!subject.id) return json({ error: "not_found" }, 404);
  const r = await heartbeat(subject, id, Number(b?.watched) || 0, Number(b?.position ?? -1), b?.stopped === true);
  if (r.status === "revoked") return json({ error: "revoked" }, 409);
  if (r.status === "not_found") return json({ error: "not_found" }, 404);
  return json(r);
}
