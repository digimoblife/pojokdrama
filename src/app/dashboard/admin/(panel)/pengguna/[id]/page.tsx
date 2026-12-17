import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ADMIN_PATH, requireAdmin } from "@/lib/admin-auth";
import { membershipOf } from "@/lib/user-auth";
import { USER_STATUS, type UserStatus } from "@/lib/admin-users";
import { quotaStatus, subjectOf } from "@/lib/play";
import { grantUser, revokeUser, sendUserReset, toggleBan } from "../../../actions";
import { Flash, first, type SP } from "@/components/admin/Flash";
import { Select } from "@/components/Select";
import { isNewBuyer } from "@/lib/orders";
import { activityOf, watchingOf } from "@/lib/user-activity";
import { Bars, VBars, fmtN } from "@/components/admin/Charts";

const dt = (x: Date | null) => x ? x.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }) : "—";
const dur = (s: number) => (s < 60 ? `${s} dtk` : s < 3600 ? `${Math.floor(s / 60)} mnt${s % 60 ? ` ${s % 60} dtk` : ""}` : `${Math.floor(s / 3600)} j ${Math.floor((s % 3600) / 60)} mnt`);
const ORDER = { paid: "Lunas", pending: "Menunggu", expired: "Kedaluwarsa", failed: "Gagal", refunded: "Refund" } as const;

export default async function UserDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  await requireAdmin();
  const id = parseInt((await params).id, 10);
  const sp = await searchParams;
  if (!Number.isInteger(id)) notFound();
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, id)).limit(1);
  if (!u) notFound();

  const m = await membershipOf(u.id);
  const members = await db.select().from(schema.memberships).where(eq(schema.memberships.userId, u.id)).orderBy(desc(schema.memberships.id)).limit(50);
  const orders = await db.select({ o: schema.orders, plan: schema.plans.name }).from(schema.orders)
    .innerJoin(schema.plans, eq(schema.plans.id, schema.orders.planId)).where(eq(schema.orders.userId, u.id)).orderBy(desc(schema.orders.createdAt)).limit(50);
  const watching = await watchingOf(u.id);
  const plans = await db.select().from(schema.plans).orderBy(asc(schema.plans.sort));
  const newBuyer = await isNewBuyer(u.id);
  const quota = await quotaStatus(subjectOf({ id: u.id, name: u.name, email: u.email, role: u.role, premium: m }, null, ""));
  const akt = [7, 30, 90].includes(parseInt(first(sp.akt), 10)) ? parseInt(first(sp.akt), 10) : 30;
  const act = await activityOf(u.id, akt);
  const st: UserStatus = u.isBanned ? "blokir" : m.active ? (m.lifetime ? "lifetime" : "premium") : members.length ? "berakhir" : "gratis";

  return (
    <>
      <div className="pgh"><div><h1>{u.name}</h1><p>{u.email}</p></div>
        <div className="tools"><Link className="btn gh" href={`${ADMIN_PATH}/pengguna`}>Kembali</Link></div></div>
      <Flash ok={first(sp.ok)} err={first(sp.err)} />

      <div className="g2">
        <div className="card">
          <h2>Akun</h2>
          <dl className="dgl">
            <dt>Status</dt><dd><span className={`badge ${USER_STATUS[st][1]}`}>{USER_STATUS[st][0]}</span></dd>
            <dt>Premium sampai</dt><dd>{m.active ? (m.lifetime ? "Selamanya (Lifetime)" : `${dt(m.endsAt)} WIB`) : "—"}</dd>
            <dt>Masuk dengan</dt><dd>{[u.passwordHash ? "Email + password" : null, u.googleId ? "Google" : null].filter(Boolean).join(", ") || "—"}</dd>
            <dt>Bergabung</dt><dd>{dt(u.createdAt)}</dd>
            <dt>Kuota hari ini</dt><dd>{quota.limit === null ? "Tanpa batas" : `${quota.used} dari ${quota.limit}`}</dd>
            <dt>Peran</dt><dd>{u.role === "admin" ? "Admin" : "Pengguna"}</dd>
          </dl>
        </div>
        <div className="card" style={{ display: "grid", gap: 14, alignContent: "start" }}>
          <h2 style={{ marginBottom: 0 }}>Aksi</h2>
          <form action={sendUserReset}>
            <input type="hidden" name="id" value={u.id} />
            <button className="btn gh" type="submit" disabled={u.isBanned}>Kirim {u.passwordHash ? "tautan reset password" : "petunjuk masuk Google"}</button>
          </form>
          {u.role !== "admin" && (
            <form action={toggleBan} style={{ display: "grid", gap: 8 }}>
              <input type="hidden" name="id" value={u.id} />
              {!u.isBanned && <input className="fi" name="reason" placeholder="Alasan blokir (wajib)" aria-label="Alasan blokir" maxLength={200} />}
              <div><button className="btn gh" type="submit">{u.isBanned ? "Buka blokir" : "Blokir akun"}</button></div>
              {!u.isBanned && <small className="mu2">Memblokir mengeluarkan pengguna dari semua perangkat dan menghentikan pemutaran.</small>}
            </form>
          )}
        </div>
      </div>

      <div className="g2">
        <form action={grantUser} className="card" style={{ display: "grid", gap: 12, alignContent: "start" }}>
          <input type="hidden" name="id" value={u.id} />
          <h2 style={{ marginBottom: 0 }}>Beri membership manual</h2>
          <p className="mu2" style={{ margin: 0 }}>Untuk pembayaran manual atau kompensasi. Durasi ditambahkan ke sisa premium yang masih aktif.</p>
          <div className="fgrid">
            <label className="fr">Paket
              <Select name="plan" ariaLabel="Paket" defaultValue={String(plans.find((p) => p.code === "d30")?.id ?? "custom")}
                options={[...plans.map((p) => ({ value: String(p.id), label: `${p.name}${p.isActive ? "" : " (nonaktif)"}` })), { value: "custom", label: "Jumlah hari lain…" }]} />
            </label>
            <label className="fr">Jumlah hari <small>hanya untuk “Jumlah hari lain”</small>
              <input className="fi" name="days" type="number" min={1} max={3650} placeholder="mis. 3" />
            </label>
          </div>
          <label className="fr">Alasan (wajib)<input className="fi" name="reason" required minLength={3} maxLength={200} placeholder="mis. Transfer BCA 6 Des, Rp 30.000" /></label>
          <div><button className="btn pre" type="submit" disabled={m.active && m.lifetime}>Beri membership</button></div>
          {m.active && m.lifetime && <small className="mu2">Pengguna sudah Lifetime.</small>}
        </form>
        <form action={revokeUser} className="card" style={{ display: "grid", gap: 12, alignContent: "start" }}>
          <input type="hidden" name="id" value={u.id} />
          <h2 style={{ marginBottom: 0 }}>Cabut membership</h2>
          <p className="mu2" style={{ margin: 0 }}>Semua membership aktif berakhir sekarang. Pengguna kembali ke kuota akun gratis.</p>
          <label className="fr">Alasan (wajib)<input className="fi" name="reason" required minLength={3} maxLength={200} placeholder="mis. Refund order" /></label>
          <div><button className="btn gh" type="submit" disabled={!m.active}>Cabut membership</button></div>
        </form>
      </div>

      <h2 className="vt">Riwayat membership</h2>
      <div className="tw" style={{ marginBottom: 18 }}><table>
        <thead><tr><th>Mulai</th><th>Berakhir</th><th>Sumber</th><th>Catatan</th></tr></thead>
        <tbody>
          {members.length === 0 && <tr><td colSpan={4} className="mu2">Belum pernah premium.</td></tr>}
          {members.map((x) => (
            <tr key={x.id}><td>{dt(x.startsAt)}</td><td>{x.isLifetime ? "Lifetime" : dt(x.endsAt)}</td><td>{x.source === "manual" ? "Manual (admin)" : "Order"}</td><td className="mu2">{x.note ?? "—"}</td></tr>
          ))}
        </tbody>
      </table></div>

      <h2 className="vt">Order</h2>
      <p className="mu2">{newBuyer ? "Masih pengguna baru: belum pernah membeli, berhak atas harga pengguna baru." : "Sudah pernah membeli: memakai harga normal."}</p>
      <div className="tw" style={{ marginBottom: 18 }}><table>
        <thead><tr><th>Invoice</th><th>Paket</th><th className="num">Nominal</th><th>Status</th><th>Tanggal</th></tr></thead>
        <tbody>
          {orders.length === 0 && <tr><td colSpan={5} className="mu2">Belum ada order.</td></tr>}
          {orders.map(({ o, plan }) => (
            <tr key={o.id}><td>{o.invoiceNo}</td><td>{plan}</td><td className="num">Rp {o.amount.toLocaleString("id-ID")}</td><td>{ORDER[o.status]}</td><td>{dt(o.createdAt)}</td></tr>
          ))}
        </tbody>
      </table></div>

      <h2 className="vt">Riwayat tonton</h2>
      <p className="mu2" style={{ marginBottom: 12 }}>Dari sesi pemutaran video (sesi yang benar-benar menonton), sejak akun dibuat. Posisi terakhir adalah titik lanjut menonton saat ini.</p>
      {watching.totals.sessions === 0 ? <p className="mu2" style={{ marginBottom: 18 }}>Belum menonton.</p> : (
        <>
          <div className="kp" style={{ marginBottom: 16 }}>
            <div className="card"><div className="l">Sesi tonton</div><div className="v">{fmtN(watching.totals.sessions)}</div><div className="d up">{watching.totals.days} hari berbeda</div></div>
            <div className="card"><div className="l">Total waktu tonton</div><div className="v">{dur(watching.totals.seconds)}</div><div className="d up"> </div></div>
            <div className="card"><div className="l">Judul berbeda</div><div className="v">{watching.totals.titles}</div><div className="d up"> </div></div>
            <div className="card"><div className="l">Rata-rata per sesi</div><div className="v">{dur(Math.round(watching.totals.seconds / watching.totals.sessions))}</div><div className="d up"> </div></div>
          </div>
          <h3 className="vt">Judul yang ditonton</h3>
          <div className="tw" style={{ marginBottom: 18 }}><table>
            <thead><tr><th>Judul</th><th className="num">Sesi</th><th className="num">Episode</th><th className="num">Total waktu</th><th>Posisi terakhir</th><th>Terakhir ditonton</th></tr></thead>
            <tbody>{watching.titles.map((x) => (
              <tr key={x.id}>
                <td><Link href={`${ADMIN_PATH}/katalog/${x.id}`}>{x.title}</Link><div className="mu2">{x.category} · {x.type === "film" ? "Film" : "Serial"}</div></td>
                <td className="num">{x.sessions}</td>
                <td className="num">{x.type === "film" ? "—" : x.episodes}</td>
                <td className="num">{dur(x.seconds)}</td>
                <td>{x.resumePos == null ? "—" : `${x.type === "film" ? "" : `Eps ${x.resumeEp} · `}${Math.floor(x.resumePos / 60)}:${String(x.resumePos % 60).padStart(2, "0")}`}</td>
                <td>{dt(x.last)}</td>
              </tr>
            ))}</tbody>
          </table></div>
          <h3 className="vt">Sesi tonton terakhir (50)</h3>
          <div className="tw" style={{ marginBottom: 18 }}><table>
            <thead><tr><th>Mulai</th><th>Judul</th><th>Bagian</th><th>Kualitas</th><th className="num">Lama ditonton</th></tr></thead>
            <tbody>{watching.recent.map((r, i) => (
              <tr key={i}>
                <td style={{ whiteSpace: "nowrap" }}>{dt(r.at)}</td><td>{r.title}</td>
                <td>{r.type === "film" ? "Film" : `Episode ${r.episode}`}</td>
                <td>{r.quality}p</td>
                <td className="num">{dur(r.seconds)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", margin: "28px 0 4px" }}>
        <h2 className="vt" style={{ margin: 0 }}>Aktivitas halaman</h2>
        <form method="get" className="tools">
          <Select name="akt" ariaLabel="Periode aktivitas" defaultValue={String(akt)} options={[{ value: "7", label: "7 hari" }, { value: "30", label: "30 hari" }, { value: "90", label: "90 hari" }]} />
          <button className="btn gh" type="submit">Terapkan</button>
        </form>
      </div>
      <p className="mu2" style={{ marginBottom: 14 }}>Halaman yang dibuka saat pengguna ini login, dan berapa lama halaman terlihat di layar (tab aktif). Disimpan 90 hari. Pencatatan dimulai sejak fitur ini aktif, dan tamu tidak dicatat.</p>
      {act.totals.views === 0 ? <p className="mu2">Belum ada aktivitas tercatat pada periode ini.</p> : (
        <>
          <div className="kp" style={{ marginBottom: 16 }}>
            <div className="card"><div className="l">Halaman dibuka</div><div className="v">{fmtN(act.totals.views)}</div><div className="d up"> </div></div>
            <div className="card"><div className="l">Total waktu</div><div className="v">{dur(act.totals.seconds)}</div><div className="d up"> </div></div>
            <div className="card"><div className="l">Rata-rata per halaman</div><div className="v">{dur(Math.round(act.totals.seconds / act.totals.views))}</div><div className="d up"> </div></div>
            <div className="card"><div className="l">Hari aktif</div><div className="v">{act.totals.days}</div><div className="d up">dari {akt} hari</div></div>
          </div>
          <div className="g2" style={{ marginBottom: 16 }}>
            <div className="card"><h2>Jam aktif (WIB)</h2><p className="mu" style={{ fontSize: 12, margin: "4px 0 8px" }}>Jumlah halaman dibuka per jam.</p>
              <VBars values={act.hours} labels={act.hours.map((_, h) => String(h))} label="Halaman dibuka per jam" /></div>
            <div className="card"><h2>Kategori paling lama</h2><p className="mu" style={{ fontSize: 12, margin: "4px 0 10px" }}>Menurut total waktu di halaman judul.</p>
              <Bars items={act.categories} fmt={dur} empty="Belum membuka halaman judul." /></div>
          </div>
          <h3 className="vt">Halaman paling lama dibuka</h3>
          <div className="tw" style={{ marginBottom: 18 }}><table>
            <thead><tr><th>Halaman</th><th className="num">Dibuka</th><th className="num">Total waktu</th><th className="num">Rata-rata</th></tr></thead>
            <tbody>{act.pages.map((p) => (
              <tr key={p.key}><td>{p.label}</td><td className="num">{p.views}</td><td className="num">{dur(p.seconds)}</td><td className="num">{dur(Math.round(p.seconds / p.views))}</td></tr>
            ))}</tbody>
          </table></div>
          <h3 className="vt">Riwayat halaman (40 terakhir)</h3>
          <p className="mu2" style={{ marginBottom: 8 }}>Dari yang terbaru. Jeda = selang waktu sejak halaman sebelumnya dibuka.</p>
          <div className="tw"><table>
            <thead><tr><th>Waktu</th><th>Halaman</th><th className="num">Lama dilihat</th><th className="num">Jeda</th></tr></thead>
            <tbody>{act.recent.map((r, i) => (
              <tr key={i}><td style={{ whiteSpace: "nowrap" }}>{dt(r.at)}</td><td>{r.label}{r.label !== r.path && <div className="mu2">{r.path}</div>}</td><td className="num">{r.seconds ? dur(r.seconds) : "—"}</td>
                <td className="num">{act.recent[i + 1] ? `+${dur(Math.max(0, Math.round((r.at.getTime() - act.recent[i + 1].at.getTime()) / 1000)))}` : "—"}</td></tr>
            ))}</tbody>
          </table></div>
        </>
      )}
    </>
  );
}
