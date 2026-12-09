import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/admin-auth";
import { getSettings } from "@/lib/settings";
import { saveQuota } from "../../actions";
import { Flash, first, type SP } from "@/components/admin/Flash";

function F({ k, label, hint, v }: { k: string; label: string; hint: string; v: number }) {
  return <label className="fr">{label}<input className="fi" name={k} type="number" defaultValue={v} required /><small>{hint}</small></label>;
}

export default async function SettingsPage({ searchParams }: { searchParams: SP }) {
  await requireAdmin();
  const sp = await searchParams;
  const s = await getSettings();
  const logs = await db.select({ a: schema.auditLogs, who: schema.users.name }).from(schema.auditLogs)
    .leftJoin(schema.users, eq(schema.users.id, schema.auditLogs.adminId)).orderBy(desc(schema.auditLogs.at)).limit(50);
  return (
    <>
      <div className="pgh"><div><h1>Pengaturan</h1><p>Kuota tonton dan masa berlaku token.</p></div></div>
      <Flash ok={first(sp.ok)} err={first(sp.err)} />
      <form action={saveQuota} className="card" style={{ marginBottom: 18 }}>
        <h2>Kuota tonton</h2>
        <div className="fgrid">
          <F k="quota.guest_per_day" v={s["quota.guest_per_day"]} label="Tamu (judul per hari)" hint="0 sampai 50" />
          <F k="quota.free_per_day" v={s["quota.free_per_day"]} label="Akun gratis (judul per hari)" hint="0 sampai 50" />
          <F k="quota.free_episodes_per_series" v={s["quota.free_episodes_per_series"]} label="Episode gratis per serial" hint="Berlaku untuk tamu dan akun gratis; film tidak terpengaruh" />
          <F k="quota.commit_seconds" v={s["quota.commit_seconds"]} label="Ambang kuota terpakai (detik)" hint="Kuota dihitung setelah ditonton selama ini" />
          <F k="token.ttl_minutes" v={s["token.ttl_minutes"]} label="Masa berlaku token video (menit)" hint="1 sampai 1440" />
        </div>
        <div style={{ marginTop: 14 }}><button className="btn pri" type="submit">Simpan pengaturan</button></div>
      </form>
      <h2 className="vt">Log audit (50 terbaru)</h2>
      <div className="tw"><table>
        <thead><tr><th>Waktu</th><th>Admin</th><th>Aksi</th></tr></thead>
        <tbody>
          {logs.length === 0 && <tr><td colSpan={3} className="mu2">Belum ada.</td></tr>}
          {logs.map(({ a, who }) => (
            <tr key={a.id}><td style={{ whiteSpace: "nowrap" }}>{a.at.toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Jakarta" })}</td><td>{who ?? "—"}</td><td>{a.action}</td></tr>
          ))}
        </tbody>
      </table></div>
    </>
  );
}
