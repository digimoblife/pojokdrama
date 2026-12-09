import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { json, sameOrigin } from "@/lib/api";
import { getUser } from "@/lib/user-auth";

/** Tambah atau hapus favorit. Tamu menerima 401 dan diminta masuk. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const user = await getUser();
  if (!user) return json({ error: "login" }, 401);
  const b = await req.json().catch(() => null) as { titleId?: unknown; on?: unknown } | null;
  const titleId = Number(b?.titleId);
  if (!Number.isInteger(titleId) || titleId < 1) return json({ error: "bad_request" }, 400);
  const f = schema.favorites;
  if (b?.on === true) {
    const [t] = await db.select({ id: schema.titles.id }).from(schema.titles).where(eq(schema.titles.id, titleId)).limit(1);
    if (!t) return json({ error: "not_found" }, 404);
    await db.insert(f).values({ userId: user.id, titleId }).onConflictDoNothing();
  } else {
    await db.delete(f).where(and(eq(f.userId, user.id), eq(f.titleId, titleId)));
  }
  return json({ fav: b?.on === true });
}
