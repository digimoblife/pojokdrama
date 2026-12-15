import Link from "next/link";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { ADMIN_PATH, requireAdmin } from "@/lib/admin-auth";
import { MODES, getMode, type Mode } from "@/lib/catalog-api/config";
import { listTokens } from "@/lib/catalog-api/tokens";
import { Flash, first, type SP } from "@/components/admin/Flash";
import { TokenForm } from "@/components/admin/TokenForm";
import { linkTitle, revokeTokenAction, rollbackAction, saveMode } from "./actions";

export const dynamic = "force-dynamic";

const MODE_INFO: Record<Mode, [string, string]> = {
  off: ["Mati (kill switch)", "Semua endpoint sinkronisasi menolak permintaan."],
  shadow: ["Shadow", "Preview jalan, commit hanya mencatat keputusan. Katalog tidak berubah. Pakai ini untuk membandingkan hasil otomatis."],
  mapped: ["Otomatis untuk judul terpetakan", "Episode, jadwal, dan status judul terpetakan ditulis otomatis. Judul baru dibuat sebagai draft."],
  full: ["Otomatis penuh", "Seperti di atas, dan judul baru yang lolos quality gate langsung terbit. Yang tidak lolos masuk karantina (draft)."],
};
const when = (d: Date | null) => (d ? d.toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Jakarta" }) : "—");

export default async function IntegrasiPage({ searchParams }: { searchParams: SP }) {
  await requireAdmin();
  const sp = await searchParams;
  const [mode, tokens, runs, quarantined] = await Promise.all([
    getMode(), listTokens(),
    db.select().from(schema.syncRuns).orderBy(desc(schema.syncRuns.createdAt)).limit(25),
    db.select({ id: schema.titles.id, title: schema.titles.title, year: schema.titles.year, reason: schema.titles.quarantineReason })
      .from(schema.titles).where(and(isNotNull(schema.titles.quarantineReason), eq(schema.titles.status, "draft"))).orderBy(desc(schema.titles.updatedAt)).limit(50),
  ]);
  const conflicts = runs.flatMap((r) => ((r.conflicts ?? []) as { code: string; source_slug?: string; message: string }[]).map((c) => ({ run: r, c }))).slice(0, 15);

  return (
    <>
      <div className="pgh"><div><h1>Integrasi katalog</h1><p>API sinkronisasi untuk Muse: token, mode otomatis, karantina, dan riwayat.</p></div></div>
      <Flash ok={first(sp.ok)} err={first(sp.err)} />

      <form action={saveMode} className="card" style={{ marginBottom: 18 }}>
        <h2>Mode sinkronisasi</h2>
        <p className="mu" style={{ fontSize: 13 }}>Urutan aktivasi yang disarankan: Shadow, lalu otomatis untuk judul terpetakan, lalu otomatis penuh. Pilih Mati untuk menghentikan semuanya seketika.</p>
        <div style={{ display: "grid", gap: 8, margin: "10px 0" }}>
          {MODES.map((m) => (
            <label key={m} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
              <input type="radio" name="mode" value={m} defaultChecked={m === mode} />
              <span><b>{MODE_INFO[m][0]}</b>{m === mode && <span className="badge b-ok" style={{ marginLeft: 8 }}>Aktif</span>}<br /><span className="mu" style={{ fontSize: 13 }}>{MODE_INFO[m][1]}</span></span>
            </label>
          ))}
        </div>
        <button className="btn pri" type="submit">Simpan mode</button>
      </form>

      <h2 className="vt">Token integrasi</h2>
      <div className="tw"><table>
        <thead><tr><th>Nama</th><th>Awalan</th><th>Scope</th><th>Berlaku sampai</th><th>Terakhir dipakai</th><th>Status</th><th /></tr></thead>
        <tbody>
          {tokens.length === 0 && <tr><td colSpan={7} className="mu2">Belum ada token.</td></tr>}
          {tokens.map((t) => {
            const dead = t.revokedAt || (t.expiresAt && t.expiresAt < new Date());
            return (
              <tr key={t.id}>
                <td>{t.name}</td><td><code>{t.prefix}…</code></td><td>{t.scopes.join(", ")}</td>
                <td>{t.expiresAt ? when(t.expiresAt) : "Tanpa batas"}</td><td>{when(t.lastUsedAt)}</td>
                <td>{t.revokedAt ? "Dicabut" : dead ? "Kedaluwarsa" : "Aktif"}</td>
                <td>{!t.revokedAt && <form action={revokeTokenAction}><input type="hidden" name="id" value={t.id} /><button className="btn gh" type="submit">Cabut</button></form>}</td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
      <TokenForm />
      <p className="mu" style={{ fontSize: 13, margin: "8px 0 24px" }}>Merotasi token: buat token baru, pasang di Muse, lalu cabut yang lama.</p>

      <h2 className="vt">Karantina ({quarantined.length})</h2>
      <p className="mu" style={{ fontSize: 13 }}>Judul dari API yang ditahan sebagai draft. Periksa lalu terbitkan di Katalog; karantina otomatis hilang saat diterbitkan.</p>
      <div className="tw"><table>
        <thead><tr><th>Judul</th><th>Alasan</th></tr></thead>
        <tbody>
          {quarantined.length === 0 && <tr><td colSpan={2} className="mu2">Tidak ada.</td></tr>}
          {quarantined.map((q) => <tr key={q.id}><td><Link href={`${ADMIN_PATH}/katalog/${q.id}`}>{q.title} ({q.year})</Link></td><td>{q.reason}</td></tr>)}
        </tbody>
      </table></div>

      <h2 className="vt" style={{ marginTop: 24 }}>Konflik terbaru</h2>
      <div className="tw"><table>
        <thead><tr><th>Waktu</th><th>Kode</th><th>Slug sumber</th><th>Pesan</th></tr></thead>
        <tbody>
          {conflicts.length === 0 && <tr><td colSpan={4} className="mu2">Tidak ada konflik.</td></tr>}
          {conflicts.map(({ run, c }, i) => <tr key={i}><td style={{ whiteSpace: "nowrap" }}>{when(run.createdAt)}</td><td><code>{c.code}</code></td><td>{c.source_slug ?? "—"}</td><td>{c.message}</td></tr>)}
        </tbody>
      </table></div>

      <form action={linkTitle} className="card" style={{ margin: "18px 0" }}>
        <h2>Tautkan judul lama ke sumber</h2>
        <p className="mu" style={{ fontSize: 13 }}>Untuk judul yang ditandai possible_duplicate: hubungkan ke source_slug supaya sinkronisasi berikutnya memperbarui judul ini, bukan membuat yang baru.</p>
        <div className="fgrid">
          <label className="fr">ID judul katalog<input className="fi" name="title_id" type="number" required /></label>
          <label className="fr">Sumber<input className="fi" name="source" defaultValue="drakorid" required /></label>
          <label className="fr">source_slug<input className="fi" name="source_slug" required /></label>
        </div>
        <div style={{ marginTop: 10 }}><button className="btn pri" type="submit">Tautkan</button></div>
      </form>

      <h2 className="vt">Riwayat sinkronisasi (25 terbaru)</h2>
      <div className="tw"><table>
        <thead><tr><th>Waktu</th><th>ID</th><th>Jenis</th><th>Status</th><th>Mode</th><th>Ringkasan</th><th /></tr></thead>
        <tbody>
          {runs.length === 0 && <tr><td colSpan={7} className="mu2">Belum ada.</td></tr>}
          {runs.map((r) => {
            const s = (r.summary ?? {}) as Record<string, number>;
            return (
              <tr key={r.id}>
                <td style={{ whiteSpace: "nowrap" }}>{when(r.createdAt)}</td><td><code>{r.id}</code></td><td>{r.kind}</td><td>{r.status}</td><td>{r.mode}</td>
                <td>{s.titles_created ?? 0} baru, {s.titles_updated ?? 0} diubah, {s.episodes_created ?? 0} eps baru, {s.conflicts ?? 0} konflik</td>
                <td>{r.kind === "commit" && r.status === "ok" && ((r.undo ?? []) as unknown[]).length > 0 && <form action={rollbackAction}><input type="hidden" name="id" value={r.id} /><button className="btn gh" type="submit">Rollback</button></form>}</td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
    </>
  );
}
