import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Icon } from "@/components/Icon";
import { requireUser } from "@/lib/user-auth";
import { ageOk } from "@/lib/age";
import { cardsByIds, titleHref } from "@/lib/titles";
import { removeHistory } from "../actions";

const ago = (d: Date) => {
  const m = Math.floor((Date.now() - d.getTime()) / 60e3);
  if (m < 1) return "baru saja";
  if (m < 60) return `${m} menit lalu`;
  if (m < 1440) return `${Math.floor(m / 60)} jam lalu`;
  return `${Math.floor(m / 1440)} hari lalu`;
};
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default async function Riwayat() {
  const u = await requireUser("/akun/riwayat");
  const h = schema.watchHistory;
  const rows = await db.select().from(h).where(eq(h.userId, u.id)).orderBy(desc(h.updatedAt)).limit(100);
  const cards = new Map((await cardsByIds(rows.map((r) => r.titleId), await ageOk())).map((c) => [c.id, c]));
  const items = rows.filter((r) => cards.has(r.titleId));

  if (!items.length) return (
    <div className="ph" style={{ marginTop: 10 }}><h2 style={{ fontSize: 20, fontWeight: 800 }}>Belum ada riwayat tonton</h2>
      <p>Judul yang kamu putar akan muncul di sini dan di Lanjutkan Menonton.</p>
      <div style={{ marginTop: 16 }}><Link className="btn pri lg" href="/katalog">Jelajahi katalog</Link></div></div>
  );
  return (
    <>
      <div className="sechead"><h2>Riwayat tonton</h2>
        <form action={removeHistory}><input type="hidden" name="all" value="1" /><button className="btn gh" type="submit">Hapus semua</button></form></div>
      <div className="card" style={{ padding: 0 }}>
        {items.map((r) => {
          const t = cards.get(r.titleId)!;
          return (
            <div className="txr" key={r.titleId}>
              <div style={{ minWidth: 0 }}>
                <Link href={titleHref(t, r.episodeNumber || undefined)}><b>{t.title}</b></Link>
                <p className="mu" style={{ fontSize: 13 }}>{t.type === "series" ? `Episode ${r.episodeNumber} · ` : ""}berhenti di {mmss(r.positionSeconds)} · {ago(r.updatedAt)}</p>
              </div>
              <div className="r" style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <Link className="btn pri" href={titleHref(t, r.episodeNumber || undefined)}><Icon name="play" />Lanjutkan</Link>
                <form action={removeHistory}><input type="hidden" name="titleId" value={r.titleId} />
                  <button className="btn gh" type="submit" aria-label={`Hapus ${t.title} dari riwayat`} style={{ width: 38, padding: 0 }}><Icon name="x" /></button></form>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
