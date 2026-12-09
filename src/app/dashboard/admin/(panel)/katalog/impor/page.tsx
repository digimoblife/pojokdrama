import Link from "next/link";
import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { ADMIN_PATH, requireAdmin } from "@/lib/admin-auth";
import { IMPORT_COLUMNS } from "@/lib/import";
import { uploadImport } from "../../../actions";
import { Flash, first, type SP } from "@/components/admin/Flash";

const STATUS: Record<string, string> = { preview: "Menunggu konfirmasi", running: "Berjalan", done: "Selesai", failed: "Gagal" };

export default async function ImportPage({ searchParams }: { searchParams: SP }) {
  await requireAdmin();
  const sp = await searchParams;
  const jobs = await db.select().from(schema.importJobs).orderBy(desc(schema.importJobs.createdAt)).limit(10);
  return (
    <>
      <div className="pgh"><div><h1>Impor katalog</h1><p>Unggah CSV atau JSON. Anda akan melihat pratinjau sebelum apa pun disimpan.</p></div>
        <div className="tools">
          <a className="btn gh" href={`${ADMIN_PATH}/katalog/impor/rapikan`}>Rapikan CSV</a>
          <a className="btn gh" href={`${ADMIN_PATH}/katalog/impor/templat?f=csv`}>Templat CSV</a>
          <a className="btn gh" href={`${ADMIN_PATH}/katalog/impor/templat?f=json`}>Templat JSON</a>
        </div></div>
      <Flash ok={first(sp.ok)} err={first(sp.err)} />
      <form action={uploadImport} className="card" style={{ marginBottom: 18 }}>
        <div className="dz">
          <p><b>Pilih berkas .csv atau .json</b> (maksimal 8 MB)</p>
          <input type="file" name="file" accept=".csv,.json,.txt,text/csv,application/json" required aria-label="Berkas impor" />
        </div>
        <div style={{ marginTop: 14 }}><button className="btn pri" type="submit">Unggah dan pratinjau</button></div>
      </form>
      <h2 className="vt">Format kolom</h2>
      <div className="tw" style={{ marginBottom: 6 }}><table>
        <thead><tr><th>Kolom</th><th>Wajib</th><th>Aturan</th></tr></thead>
        <tbody>{IMPORT_COLUMNS.map((c) => <tr key={c.key}><td><b>{c.label}</b></td><td>{c.required ? "Ya" : "Tidak"}</td><td className="mu2">{c.rule}</td></tr>)}</tbody>
      </table></div>
      <p className="mu2" style={{ marginBottom: 6 }}>Satu baris = satu film atau satu episode. Judul yang sudah ada (judul, tahun, dan kategori sama) diperbarui, bukan digandakan.</p>
      <h2 className="vt">Impor terakhir</h2>
      <div className="tw"><table>
        <thead><tr><th>Waktu</th><th>Berkas</th><th className="num">Baris</th><th className="num">Judul</th><th className="num">Ditolak</th><th>Status</th><th></th></tr></thead>
        <tbody>
          {jobs.length === 0 && <tr><td colSpan={7} className="mu2">Belum ada impor.</td></tr>}
          {jobs.map((j) => (
            <tr key={j.id}>
              <td>{j.createdAt.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" })}</td>
              <td>{j.fileName}</td><td className="num">{j.rowsRead}</td><td className="num">{j.titlesCount}</td><td className="num">{j.rejectedCount}</td>
              <td>{STATUS[j.status] ?? j.status}</td>
              <td><Link href={`${ADMIN_PATH}/katalog/impor/${j.id}`}>Buka</Link></td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </>
  );
}
