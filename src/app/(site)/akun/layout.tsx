import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { AkunTabs } from "@/components/AkunTabs";
import { requireUser } from "@/lib/user-auth";
import { db, schema } from "@/db";
import { and, eq, sql } from "drizzle-orm";
import { quotaStatus, subjectOf } from "@/lib/play";
import { logoutUser } from "../masuk/actions";
import { promoFor } from "@/lib/promo";

export const metadata: Metadata = { title: "Profil", robots: { index: false } };
export const dynamic = "force-dynamic";

const fmtDate = (d: Date) => d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });

export default async function AkunLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser("/akun");
  const q = await quotaStatus(subjectOf(u, null, ""));
  const p = u.premium;
  const promo = p.active ? null : await promoFor(u.id);
  const [{ n: unread }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.tickets).where(and(eq(schema.tickets.userId, u.id), eq(schema.tickets.userUnread, true)));
  return (
    <div className="container">
      <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-.02em", margin: "26px 0 16px" }}>Profil</h1>
      <div className="card">
        <div className="prof">
          <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
            <span className="avatar" style={{ width: 56, height: 56, fontSize: 22, flex: "none" }}>{u.name.charAt(0).toUpperCase()}</span>
            <div style={{ minWidth: 0 }}>
              <h2 style={{ fontSize: 18, fontWeight: 800 }}>{u.name}</h2>
              <p className="mu" style={{ fontSize: 13, marginBottom: 6, overflowWrap: "anywhere" }}>{u.email}</p>
              {p.active
                ? <span className="badge b-pre"><Icon name="crown" />{p.lifetime ? "Premium Lifetime" : `Premium sampai ${fmtDate(p.endsAt!)}`}</span>
                : <span className="badge b-neu">Akun gratis</span>}
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Link className={`btn ${p.active ? "gh" : "pre"}`} href="/harga"><Icon name="crown" />{p.active ? (p.lifetime ? "Lihat paket" : "Perpanjang") : "Lihat paket"}</Link>
            <form action={logoutUser}><button className="btn gh" type="submit"><Icon name="out" />Keluar</button></form>
          </div>
        </div>
        {!p.active && (
          <div className="upsell">
            <span className="t"><b>Belum berlangganan Premium.</b> Kuota hari ini: {q.used} dari {q.limit}. Premium tanpa batas kuota dan bisa 720p.{promo && <> <b>Harga pengguna baru {promo.items.length > 1 ? `mulai Rp ${promo.from.toLocaleString("id-ID")}` : `${promo.name}: Rp ${promo.amount.toLocaleString("id-ID")}`}</b> untuk pembelian pertama.</>}</span>
            <Link className="btn pre" href="/harga">Upgrade</Link>
          </div>
        )}
      </div>
      <AkunTabs unread={unread} />
      {children}
    </div>
  );
}
