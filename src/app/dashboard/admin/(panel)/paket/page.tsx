import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/admin-auth";
import { savePlans } from "../../actions";
import { Flash, first, type SP } from "@/components/admin/Flash";

export default async function Plans({ searchParams }: { searchParams: SP }) {
  await requireAdmin();
  const sp = await searchParams;
  const plans = await db.select().from(schema.plans).orderBy(asc(schema.plans.sort));
  return (
    <>
      <div className="pgh"><div><h1>Paket &amp; harga</h1><p>Harga baru hanya berlaku untuk order berikutnya. Harga pengguna baru hanya untuk pembelian berbayar pertama; perpanjangan memakai harga normal.</p></div></div>
      <Flash ok={first(sp.ok)} err={first(sp.err)} />
      <form action={savePlans}>
        <div className="tw"><table>
          <thead><tr><th>Paket</th><th>Durasi</th><th>Harga (Rp)</th><th>Harga pengguna baru (Rp)</th><th>Label</th><th>Aktif</th></tr></thead>
          <tbody>
            {plans.map((p) => (
              <tr key={p.id}>
                <td><b>{p.name}</b></td>
                <td>{p.isLifetime ? "Selamanya" : `${p.durationDays} hari`}</td>
                <td><input className="fi" name={`price_${p.id}`} type="number" min={1000} step={1000} defaultValue={p.price} aria-label={`Harga ${p.name}`} style={{ width: 140 }} /></td>
                <td><input className="fi" name={`nu_${p.id}`} type="number" min={1000} step={1000} defaultValue={p.newUserPrice ?? ""} placeholder="Kosong = tidak ada" aria-label={`Harga pengguna baru ${p.name}`} style={{ width: 160 }} /></td>
                <td><input className="fi" name={`tag_${p.id}`} defaultValue={p.tag ?? ""} maxLength={24} aria-label={`Label ${p.name}`} style={{ width: 150 }} /></td>
                <td><label className="sw"><input type="checkbox" name={`active_${p.id}`} defaultChecked={p.isActive} aria-label={`Aktifkan ${p.name}`} /><i /></label></td>
              </tr>
            ))}
          </tbody>
        </table></div>
        <div style={{ marginTop: 14 }}><button className="btn pri" type="submit">Simpan paket</button></div>
      </form>
    </>
  );
}
