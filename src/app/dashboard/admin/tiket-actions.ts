"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { ADMIN_PATH, audit, requireAdmin } from "@/lib/admin-auth";
import { MAX_BODY, STATUS, isStatus, ticketNo } from "@/lib/tickets";
import { sendPushToUser } from "@/lib/push";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const go = (id: number, flash: { ok?: string; err?: string }): never => {
  const p = new URLSearchParams();
  if (flash.ok) p.set("ok", flash.ok);
  if (flash.err) p.set("err", flash.err);
  redirect(`${ADMIN_PATH}/tiket/${id}?${p}`);
};

async function load(fd: FormData) {
  const id = parseInt(str(fd, "id"), 10);
  const [t] = Number.isInteger(id) ? await db.select().from(schema.tickets).where(eq(schema.tickets.id, id)).limit(1) : [];
  if (!t) redirect(`${ADMIN_PATH}/tiket`);
  return t;
}

/** Balas pengguna. Status ikut diubah bila dipilih; tanpa pilihan, tiket baru menjadi "Diproses". */
export async function adminReply(fd: FormData) {
  const admin = await requireAdmin();
  const t = await load(fd);
  const body = str(fd, "body"), pick = str(fd, "status");
  if (!body) go(t.id, { err: "Pesan tidak boleh kosong." });
  if (body.length > MAX_BODY) go(t.id, { err: `Pesan terlalu panjang (maksimal ${MAX_BODY} karakter).` });
  const status = isStatus(pick) ? pick : t.status === "new" ? "in_progress" : t.status;
  await db.insert(schema.ticketMessages).values({ ticketId: t.id, author: "admin", authorId: admin.id, body });
  await db.update(schema.tickets).set({ status, userUnread: true, adminUnread: false, lastMessageAt: new Date() }).where(eq(schema.tickets.id, t.id));
  await sendPushToUser(t.userId, { title: "Balasan tiket " + ticketNo(t.id), body: "Admin PojokDrama membalas laporanmu. Ketuk untuk membaca.", url: `/akun/tiket/${t.id}`, tag: `tiket-${t.id}` }).catch(() => {});
  await audit(admin.id, `Membalas tiket ${ticketNo(t.id)}, status ${STATUS[status]}`, "ticket", t.id);
  go(t.id, { ok: "Balasan terkirim." });
}

/** Catatan internal: hanya terlihat admin dan tidak mengubah status atau penanda pengguna. */
export async function adminNote(fd: FormData) {
  const admin = await requireAdmin();
  const t = await load(fd);
  const body = str(fd, "body");
  if (!body) go(t.id, { err: "Catatan tidak boleh kosong." });
  if (body.length > MAX_BODY) go(t.id, { err: `Catatan terlalu panjang (maksimal ${MAX_BODY} karakter).` });
  await db.insert(schema.ticketMessages).values({ ticketId: t.id, author: "note", authorId: admin.id, body });
  go(t.id, { ok: "Catatan disimpan." });
}

export async function adminSetStatus(fd: FormData) {
  const admin = await requireAdmin();
  const t = await load(fd);
  const status = str(fd, "status");
  if (!isStatus(status)) go(t.id, { err: "Status tidak valid." });
  const s = status as keyof typeof STATUS;
  await db.update(schema.tickets).set({ status: s, adminUnread: false, ...(s !== t.status ? { userUnread: true } : {}) }).where(eq(schema.tickets.id, t.id));
  if (s !== t.status && (s === "resolved" || s === "waiting_user")) {
    await sendPushToUser(t.userId, { title: "Tiket " + ticketNo(t.id) + (s === "resolved" ? " selesai" : " menunggu balasanmu"), body: s === "resolved" ? "Masalah yang kamu laporkan sudah ditandai selesai." : "Admin membutuhkan informasi darimu.", url: `/akun/tiket/${t.id}`, tag: `tiket-${t.id}` }).catch(() => {});
  }
  await audit(admin.id, `Mengubah status tiket ${ticketNo(t.id)} menjadi ${STATUS[s]}`, "ticket", t.id, { status: t.status }, { status: s });
  go(t.id, { ok: `Status diubah menjadi ${STATUS[s]}.` });
}

/** Tutup semua tiket terbuka untuk judul dan episode yang sama (laporan serupa) sebagai "Selesai". */
export async function adminResolveGroup(fd: FormData) {
  const admin = await requireAdmin();
  const t = await load(fd);
  if (!t.titleId) go(t.id, { err: "Tiket ini tidak terkait judul tertentu." });
  const tk = schema.tickets;
  const same = and(eq(tk.titleId, t.titleId!), t.episodeNumber ? eq(tk.episodeNumber, t.episodeNumber) : undefined);
  const rows = await db.update(tk).set({ status: "resolved", userUnread: true, adminUnread: false }).where(and(same, eq(tk.status, "new"))).returning({ id: tk.id });
  const rows2 = await db.update(tk).set({ status: "resolved", userUnread: true, adminUnread: false }).where(and(same, eq(tk.status, "in_progress"))).returning({ id: tk.id });
  await audit(admin.id, `Menandai selesai ${rows.length + rows2.length} tiket serupa dengan ${ticketNo(t.id)}`, "ticket", t.id);
  go(t.id, { ok: `${rows.length + rows2.length} tiket serupa ditandai Selesai.` });
}
