import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/user-auth";
import { KINDS, MAX_BODY, STATUS, sweepTickets, ticketNo } from "@/lib/tickets";
import { PushToggle } from "@/components/PushToggle";
import { TicketProgress, TicketThread } from "@/components/TicketThread";
import { closeTicket, replyTicket } from "../../../bantuan/actions";

export const metadata = { title: "Tiket" };

type SP = Promise<Record<string, string | undefined>>;

export default async function TiketDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const id = parseInt((await params).id, 10);
  const sp = await searchParams;
  const u = await requireUser(`/akun/tiket/${id}`);
  if (!Number.isInteger(id)) notFound();
  await sweepTickets();
  const [t] = await db.select().from(schema.tickets).where(and(eq(schema.tickets.id, id), eq(schema.tickets.userId, u.id))).limit(1);
  if (!t) notFound();
  if (t.userUnread) await db.update(schema.tickets).set({ userUnread: false }).where(eq(schema.tickets.id, id));
  const msgs = await db.select().from(schema.ticketMessages).where(eq(schema.ticketMessages.ticketId, id)).orderBy(asc(schema.ticketMessages.createdAt));
  const open = t.status !== "closed";
  const href = t.titleId && t.titleLabel ? await db.select({ type: schema.titles.type, slug: schema.titles.slug }).from(schema.titles).where(eq(schema.titles.id, t.titleId)).limit(1) : [];

  return (
    <>
      <div className="sechead" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <h2>{ticketNo(t.id)} · {t.titleLabel ?? "Umum"}{t.episodeNumber ? ` · Eps ${t.episodeNumber}` : ""}</h2>
        <Link className="btn gh" href="/akun/tiket">Semua tiket</Link>
      </div>
      <p className="mu" style={{ marginBottom: 14, fontSize: 13 }}>
        {KINDS[t.kind]} · Status: <b>{STATUS[t.status]}</b>
        {href[0] && <> · <Link href={`/${href[0].type}/${href[0].slug}${t.episodeNumber ? `?ep=${t.episodeNumber}` : ""}`} style={{ color: "var(--ln)", fontWeight: 700 }}>Buka video</Link></>}
      </p>
      {sp.baru && <div className="fnote" role="status">Laporan terkirim. Admin akan memeriksanya. Balasan muncul di halaman ini (tidak ada email), jadi cek lagi nanti.</div>}
      {sp.ok && !sp.baru && <div className="fnote" role="status">{sp.ok}</div>}
      {sp.err && <div className="fnote err" role="alert">{sp.err}</div>}
      {t.status === "waiting_user" && <div className="fnote" role="status">Admin menunggu balasan kamu. Tiket ditutup otomatis bila tidak dibalas selama 7 hari.</div>}
      {sp.baru && <PushToggle compact />}
      <TicketProgress status={t.status} />
      <TicketThread messages={msgs} viewer="user" />
      <form action={replyTicket} className="tkform">
        <input type="hidden" name="id" value={t.id} />
        <textarea name="body" required maxLength={MAX_BODY} aria-label="Balasan" placeholder={open ? "Tulis balasan…" : "Tiket sudah ditutup. Membalas akan membukanya lagi."} />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn pri" type="submit">Kirim balasan</button>
        </div>
      </form>
      {open && t.status !== "closed" && (
        <form action={closeTicket} style={{ marginTop: 12 }}>
          <input type="hidden" name="id" value={t.id} />
          <button className="btn gh" type="submit">Sudah beres, tutup tiket</button>
        </form>
      )}
    </>
  );
}
