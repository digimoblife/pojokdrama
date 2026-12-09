import "server-only";
import { headers } from "next/headers";
import { clientIp } from "./admin-auth";
import { ipHash, subjectOf, type Subject } from "./play";
import { getUser, guestId, readGuestId, type User } from "./user-auth";

/** Tolak POST lintas situs (CSRF): Origin harus sama dengan host permintaan. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") === "same-origin";
  try { return new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host")); } catch { return false; }
}

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

/** Subjek kuota untuk permintaan ini. `create` membuat cookie tamu bila belum ada. */
export async function currentSubject(create: boolean): Promise<{ user: User | null; subject: Subject }> {
  const user = await getUser();
  const h = await headers();
  const iph = ipHash(await clientIp(), h.get("user-agent") ?? "");
  const guest = user ? null : create ? await guestId() : await readGuestId();
  return { user, subject: subjectOf(user, guest, iph) };
}
