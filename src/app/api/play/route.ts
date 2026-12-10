import { track } from "@/lib/analytics";
import { currentSubject, json, sameOrigin } from "@/lib/api";
import { ageOk } from "@/lib/age";
import { requestPlay } from "@/lib/play";
import { hit, limited } from "@/lib/limiter";

/** Terbitkan token putar (PRD 5.2). URL origin tidak pernah dikirim ke klien. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const b = await req.json().catch(() => null) as { titleId?: unknown; episode?: unknown; quality?: unknown } | null;
  const titleId = Number(b?.titleId), episode = Number(b?.episode ?? 0);
  const quality = b?.quality === "720" ? "720" : b?.quality === "480" ? "480" : null;
  if (!Number.isInteger(titleId) || titleId < 1 || !Number.isInteger(episode) || episode < 0 || !quality) return json({ error: "bad_request" }, 400);

  const { user, subject } = await currentSubject(true);
  const key = `play:${subject.type}:${subject.id || subject.ipHash}`;
  if (limited(key, 60, 600e3)) return json({ error: "rate_limited" }, 429);
  hit(key, 600e3);

  const r = await requestPlay(subject, titleId, episode, quality, await ageOk());
  if ("error" in r) {
    if (r.error === "quota" || r.error === "ip_limit") await track({ type: "quota_block", titleId });
    else if (r.error === "premium_episode") await track({ type: "episode_wall", titleId });
    const status = r.error === "not_found" ? 404 : 403;
    return json({ error: r.error, role: user ? (user.premium.active ? "premium" : "free") : "guest" }, status);
  }
  await track({ type: "play_start", titleId });
  return json(r);
}
