import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ADMIN_PATH, requireAdmin } from "@/lib/admin-auth";
import { Flash, first, type SP } from "@/components/admin/Flash";
import { Select } from "@/components/Select";
import { KINDS, MAX_BODY, STATUS, sweepTickets, ticketNo } from "@/lib/tickets";
import { TicketProgress, TicketThread } from "@/components/TicketThread";
import { adminNote, adminReply, adminResolveGroup, adminSetStatus } from "../../../tiket-actions";

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default async function TicketDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  await requireAdmin();
  const id = parseInt((await params).id, 10);
  const sp = await searchParams;
  if (!Number.isInteger(id)) notFound();
  await sweepTickets();
  const [row] = await db.select({ t: schema.tickets, name: schema.users.name, email: schema.users.email }).from(schema.tickets)
    .innerJoin(schema.users, eq(schema.users.id, schema.tickets.userId)).where(eq(schema.tickets.id, id)).limit(1);
  if (!row) notFound();
  const { t } = row;
  if (t.adminUnread) await db.update(schema.tickets).set({ adminUnread: false }).where(eq(schema.tickets.id, id));
  const msgs = await db.select().from(schema.ticketMessages).where(eq(schema.ticketMessages.ticketId, id)).orderBy(asc(schema.ticketMessages.createdAt));
  const [title] = t.titleId ? await db.select({ type: schema.titles.type, slug: schema.titles.slug }).from(schema.titles).where(eq(schema.titles.id, t.titleId)).limit(1) : [];
  const stOpts = Object.entries(STATUS).map(([value, label]) => ({ value, label }));

  return (
    <>
      <div className="pgh"><div><h1>{ticketNo(t.id)} · {t.titleLabel ?? "Umum"}{t.episodeNumber ? ` · Eps ${t.episodeNumber}` : ""}</h1>
        <p>{KINDS[t.kind]} · dari {row.name} ({row.email})</p></div>
        <div className="tools">
          <Link className="btn gh" href={`${ADMIN_PATH}/tiket`}>Kembali</Link>
          {title && <Link className="btn gh" href={`${ADMIN_PATH}/katalog/${t.titleId}`}>Edit URL video</Link>}
          {title && <a className="btn gh" href={`/${title.type}/${title.slug}${t.episodeNumber ? `?ep=${t.episodeNumber}` : ""}`} target="_blank" rel="noopener">Buka di situs</a>}
        </div></div>
      <Flash ok={first(sp.ok)} err={first(sp.err)} />

      <div className="card" style={{ marginBottom: 16 }}>
        <TicketProgress status={t.status} />
        <p className="mu2" style={{ margin: 0 }}>
          Info teknis: {t.tech.device ?? "tidak diketahui"}{t.tech.quality ? ` · ${t.tech.quality}p` : ""}{t.tech.at ? ` · saat menit ${fmt(t.tech.at)}` : ""}
        </p>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>Percakapan</h2>
        <TicketThread messages={msgs} viewer="admin" />
        <form action={adminReply} style={{ display: "grid", gap: 10 }}>
          <input type="hidden" name="id" value={t.id} />
          <label className="fr">Balas pengguna <small>pengguna melihatnya di Profil → Tiket (tanpa email)</small>
            <textarea name="body" required maxLength={MAX_BODY} rows={4} /></label>
          <div className="tools">
            <Select name="status" ariaLabel="Status setelah membalas" defaultValue={t.status === "new" ? "in_progress" : t.status} options={stOpts} />
            <button className="btn pri" type="submit">Kirim balasan</button>
          </div>
        </form>
      </div>

      <div className="grid2" style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))" }}>
        <form action={adminNote} className="card" style={{ display: "grid", gap: 10 }}>
          <input type="hidden" name="id" value={t.id} />
          <h2>Catatan internal</h2>
          <textarea className="fi" name="body" required maxLength={MAX_BODY} rows={3} style={{ height: "auto", padding: 10 }} placeholder="Tidak terlihat oleh pengguna" />
          <div><button className="btn gh" type="submit">Simpan catatan</button></div>
        </form>
        <div className="card" style={{ display: "grid", gap: 10, alignContent: "start" }}>
          <h2>Status</h2>
          <form action={adminSetStatus} className="tools">
            <input type="hidden" name="id" value={t.id} />
            <Select name="status" ariaLabel="Status" defaultValue={t.status} options={stOpts} />
            <button className="btn gh" type="submit">Ubah status</button>
          </form>
          {t.titleId && (
            <form action={adminResolveGroup}>
              <input type="hidden" name="id" value={t.id} />
              <button className="btn gh" type="submit">Tandai selesai semua laporan serupa</button>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
