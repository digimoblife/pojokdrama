"use server";

import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/user-auth";
import { hit, limited } from "@/lib/limiter";
import { MAX_BODY, deviceOf, isKind } from "@/lib/tickets";

const HOUR = 3600_000;
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function createTicket(fd: FormData) {
  const titleId = parseInt(str(fd, "titleId"), 10) || 0;
  const ep = parseInt(str(fd, "ep"), 10) || 0;
  const q = new URLSearchParams();
  if (titleId) q.set("judul", String(titleId));
  if (ep) q.set("ep", String(ep));
  for (const k of ["q", "at"]) if (str(fd, k)) q.set(k, str(fd, k));
  const here = `/bantuan/lapor${q.size ? `?${q}` : ""}`;
  const u = await requireUser(here);
  const fail = (err: string): never => { const p = new URLSearchParams(q); p.set("err", err); p.set("kind", str(fd, "kind")); redirect(`/bantuan/lapor?${p}`); };

  const kind = str(fd, "kind"), body = str(fd, "body");
  if (!isKind(kind)) fail("Pilih jenis masalahnya.");
  if (body.length < 5) fail("Tuliskan masalahnya dengan lebih jelas (minimal 5 karakter).");
  if (body.length > MAX_BODY) fail(`Pesan terlalu panjang (maksimal ${MAX_BODY} karakter).`);
  if (limited(`tk:${u.id}`, 5, HOUR)) fail("Terlalu banyak laporan. Coba lagi dalam satu jam.");

  let titleLabel: string | null = null, tid: number | null = null;
  if (titleId) {
    const [t] = await db.select({ id: schema.titles.id, title: schema.titles.title, type: schema.titles.type }).from(schema.titles)
      .where(and(eq(schema.titles.id, titleId), eq(schema.titles.status, "published"))).limit(1);
    if (t) { tid = t.id; titleLabel = t.title; }
  }
  const at = parseInt(str(fd, "at"), 10);
  const tech = {
    ...(str(fd, "q") === "480" || str(fd, "q") === "720" ? { quality: str(fd, "q") } : {}),
    ...(at > 0 && at < 86400 ? { at } : {}),
    device: deviceOf((await headers()).get("user-agent") ?? ""),
  };
  const id = await db.transaction(async (tx) => {
    const [t] = await tx.insert(schema.tickets).values({
      userId: u.id, titleId: tid, titleLabel, episodeNumber: tid && ep > 0 ? ep : null, kind: kind as never, tech,
    }).returning({ id: schema.tickets.id });
    await tx.insert(schema.ticketMessages).values({ ticketId: t.id, author: "user", authorId: u.id, body });
    return t.id;
  });
  hit(`tk:${u.id}`, HOUR);
  redirect(`/akun/tiket/${id}?baru=1`);
}

async function owned(id: number, userId: number) {
  const [t] = await db.select().from(schema.tickets).where(and(eq(schema.tickets.id, id), eq(schema.tickets.userId, userId))).limit(1);
  return t ?? null;
}

export async function replyTicket(fd: FormData) {
  const id = parseInt(str(fd, "id"), 10);
  const back = `/akun/tiket/${id}`;
  const u = await requireUser(back);
  const t = Number.isInteger(id) ? await owned(id, u.id) : null;
  if (!t) redirect("/akun/tiket");
  const body = str(fd, "body");
  if (!body) redirect(`${back}?err=${encodeURIComponent("Pesan tidak boleh kosong.")}`);
  if (body.length > MAX_BODY) redirect(`${back}?err=${encodeURIComponent(`Pesan terlalu panjang (maksimal ${MAX_BODY} karakter).`)}`);
  if (limited(`tkr:${u.id}`, 20, HOUR)) redirect(`${back}?err=${encodeURIComponent("Terlalu banyak pesan. Coba lagi nanti.")}`);
  hit(`tkr:${u.id}`, HOUR);
  // Membalas tiket yang sudah selesai/ditutup membukanya lagi; membalas permintaan admin kembali ke "Diproses".
  const status = t.status === "resolved" || t.status === "closed" ? "new" : t.status === "waiting_user" ? "in_progress" : t.status;
  await db.insert(schema.ticketMessages).values({ ticketId: id, author: "user", authorId: u.id, body });
  await db.update(schema.tickets).set({ status, adminUnread: true, lastMessageAt: new Date() }).where(eq(schema.tickets.id, id));
  revalidatePath(back);
  redirect(`${back}?ok=${encodeURIComponent("Pesan terkirim.")}`);
}

export async function closeTicket(fd: FormData) {
  const id = parseInt(str(fd, "id"), 10);
  const back = `/akun/tiket/${id}`;
  const u = await requireUser(back);
  const t = Number.isInteger(id) ? await owned(id, u.id) : null;
  if (!t) redirect("/akun/tiket");
  await db.update(schema.tickets).set({ status: "closed", adminUnread: false }).where(eq(schema.tickets.id, id));
  revalidatePath(back);
  redirect(`${back}?ok=${encodeURIComponent("Tiket ditutup. Terima kasih.")}`);
}
