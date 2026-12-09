import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/user-auth";
import { PushToggle } from "@/components/PushToggle";
import { KINDS, STATUS, sweepTickets, ticketNo } from "@/lib/tickets";

export const metadata = { title: "Tiket saya" };

const when = (d: Date) => d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });
const cls = { new: "b-neu", in_progress: "b-pk", waiting_user: "b-pre", resolved: "b-ok", closed: "b-neu" } as const;

export default async function Tiket() {
  const u = await requireUser("/akun/tiket");
  await sweepTickets();
  const t = schema.tickets;
  const rows = await db.select().from(t).where(eq(t.userId, u.id)).orderBy(desc(t.lastMessageAt)).limit(100);
  return (
    <>
      <div className="sechead" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <h2>Tiket saya ({rows.length})</h2>
        <Link className="btn pri" href="/bantuan/lapor">Laporkan masalah</Link>
      </div>
      <PushToggle />
      {rows.length === 0 ? (
        <div className="ph" style={{ marginTop: 10 }}><h2 style={{ fontSize: 20, fontWeight: 800 }}>Belum ada tiket</h2>
          <p>Kalau ada video yang bermasalah, laporkan lewat tombol di atas atau dari pemutar.</p></div>
      ) : rows.map((r) => (
        <Link key={r.id} className="tkrow" href={`/akun/tiket/${r.id}`}>
          <div className="tt">
            <b>{ticketNo(r.id)} · {r.titleLabel ?? "Umum"}{r.episodeNumber ? ` · Eps ${r.episodeNumber}` : ""}{r.userUnread && <span className="dotn" aria-label="Ada balasan baru" />}</b>
            <small>{KINDS[r.kind]} · {when(r.lastMessageAt)}</small>
          </div>
          <span className={`badge ${cls[r.status]}`}>{STATUS[r.status]}</span>
        </Link>
      ))}
    </>
  );
}
