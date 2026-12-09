"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/user-auth";

export async function removeHistory(fd: FormData) {
  const u = await requireUser("/akun/riwayat");
  const h = schema.watchHistory;
  const id = Number(fd.get("titleId"));
  if (fd.get("all") === "1") await db.delete(h).where(eq(h.userId, u.id));
  else if (Number.isInteger(id)) await db.delete(h).where(and(eq(h.userId, u.id), eq(h.titleId, id)));
  revalidatePath("/akun/riwayat");
}

export async function removeFavorite(fd: FormData) {
  const u = await requireUser("/akun/favorit");
  const id = Number(fd.get("titleId"));
  if (Number.isInteger(id)) await db.delete(schema.favorites).where(and(eq(schema.favorites.userId, u.id), eq(schema.favorites.titleId, id)));
  revalidatePath("/akun/favorit");
}
