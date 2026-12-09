import Link from "next/link";
import { ADMIN_PATH, requireAdmin } from "@/lib/admin-auth";
import { Flash, first, type SP } from "@/components/admin/Flash";
import { Select } from "@/components/Select";
import { grantFreeBulk } from "../../../actions";

export default async function FreeGrant({ searchParams }: { searchParams: SP }) {
  await requireAdmin();
  const sp = await searchParams;
  return (
    <>
      <div className="pgh"><div><h1>Beri langganan gratis</h1><p>Berikan Premium ke satu atau banyak akun sekaligus, misalnya untuk hadiah, kompensasi, atau uji coba.</p></div>
        <div className="tools"><Link className="btn gh" href={`${ADMIN_PATH}/pengguna`}>Kembali</Link></div></div>
      <Flash ok={first(sp.ok)} err={first(sp.err)} />
      <form action={grantFreeBulk} className="card" style={{ display: "grid", gap: 14, maxWidth: 640 }}>
        <label className="fr">Email pengguna <small>satu per baris (boleh dipisah koma), maksimal 100. Akun harus sudah terdaftar.</small>
          <textarea name="emails" required rows={6} placeholder={"nama@email.com\nteman@email.com"} /></label>
        <div className="fgrid">
          <label className="fr">Durasi
            <Select name="dur" ariaLabel="Durasi" defaultValue="30"
              options={[{ value: "7", label: "7 hari" }, { value: "14", label: "14 hari" }, { value: "30", label: "30 hari" }, { value: "90", label: "90 hari" }, { value: "365", label: "365 hari" }, { value: "lifetime", label: "Lifetime" }, { value: "custom", label: "Jumlah hari lain…" }]} />
          </label>
          <label className="fr">Jumlah hari <small>hanya untuk “Jumlah hari lain”</small>
            <input className="fi" name="days" type="number" min={1} max={3650} placeholder="mis. 3" /></label>
        </div>
        <label className="fr">Catatan <small>opsional, dicatat di riwayat membership dan log audit</small>
          <input className="fi" name="note" maxLength={150} placeholder="mis. Hadiah giveaway Desember" /></label>
        <p className="mu2" style={{ margin: 0 }}>Durasi ditambahkan ke sisa premium yang masih aktif. Akun yang sudah Lifetime dilewati. Pengguna yang mengaktifkan notifikasi mendapat pemberitahuan.</p>
        <div><button className="btn pre" type="submit">Beri langganan gratis</button></div>
      </form>
    </>
  );
}
