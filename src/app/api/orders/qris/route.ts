import { json } from "@/lib/api";
import { hit, limited } from "@/lib/limiter";
import { bindQris, qrisTicket } from "@/lib/orders";
import { getUser } from "@/lib/user-auth";

const INV = /^PD-\d{8}-[0-9A-F]{8}$/;

/** Token singkat agar browser pembeli membuat QRIS di Worker untuk satu order pending miliknya. */
export async function GET(req: Request) {
  const user = await getUser();
  if (!user) return json({ error: "login" }, 401);
  const rl = `oticket:${user.id}`;
  if (limited(rl, 10, 60e3)) return json({ error: "terlalu_sering" }, 429);
  hit(rl, 60e3);
  const inv = new URL(req.url).searchParams.get("inv") ?? "";
  if (!INV.test(inv)) return json({ error: "bad_request" }, 400);
  const t = await qrisTicket(user, inv);
  return "error" in t ? json(t, t.error === "not_configured" ? 503 : 409) : json(t);
}

/** Browser melaporkan id donasi hasil Worker beserta tanda tangannya; server memverifikasi lalu menyimpannya (sekali per order). */
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return json({ error: "login" }, 401);
  const rl = `obind:${user.id}`;
  if (limited(rl, 10, 60e3)) return json({ error: "terlalu_sering" }, 429);
  hit(rl, 60e3);
  const b = await req.json().catch(() => null) as { inv?: unknown; id?: unknown; att?: unknown } | null;
  if (typeof b?.inv !== "string" || !INV.test(b.inv) || typeof b.id !== "string" || typeof b.att !== "string") return json({ error: "bad_request" }, 400);
  const r = await bindQris(user, b.inv, b.id, b.att);
  return "error" in r ? json(r, r.error === "bad_signature" ? 403 : 409) : json(r);
}
