import { requireAdmin } from "@/lib/admin-auth";
import { getPopup } from "@/lib/popup";
import { popupVersion } from "@/lib/popup-core";
import { savePopup } from "../../actions";
import { Flash, first, type SP } from "@/components/admin/Flash";

export default async function PopupPage({ searchParams }: { searchParams: SP }) {
  await requireAdmin();
  const sp = await searchParams;
  const c = await getPopup();
  return (
    <>
      <div className="pgh"><div><h1>Popup promo</h1><p>Gambar yang muncul sebagai popup di situs, dengan tombol tutup. Mengganti gambar atau URL tujuan membuat popup muncul lagi bagi pengunjung yang sudah menutupnya.</p></div></div>
      <Flash ok={first(sp.ok)} err={first(sp.err)} />
      <form action={savePopup}>
        <div className="card" style={{ marginBottom: 18 }}>
          <h2>Tampilan</h2>
          <div className="fgrid">
            <div className="fr">Status
              <label className="sw" style={{ marginTop: 6 }}><input type="checkbox" name="enabled" defaultChecked={c.enabled} aria-label="Aktifkan popup" /><i /></label>
              <small>Mati = popup tidak muncul sama sekali. Popup juga tidak muncul tanpa gambar.</small></div>
            <label className="fr">Tampil untuk
              <select className="fi" name="audience" defaultValue={c.audience}>
                <option value="new">Tamu dan pengguna yang belum pernah membeli</option>
                <option value="all">Semua pengunjung non-premium</option>
              </select>
              <small>Pengguna premium aktif tidak pernah melihat popup.</small></label>
            <label className="fr">Jeda tampil (jam)
              <input className="fi" name="hours" type="number" min={1} max={720} defaultValue={c.hours} required style={{ width: 120 }} />
              <small>Setelah ditutup, popup muncul lagi paling cepat setelah jeda ini.</small></label>
          </div>
        </div>

        <div className="card" style={{ marginBottom: 18 }}>
          <h2>Gambar dan tujuan</h2>
          <div className="fgrid">
            <div className="fr">Gambar saat ini
              {c.image
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={c.image} alt={c.alt || "Pratinjau popup"} style={{ maxWidth: 220, borderRadius: 12, border: "1px solid var(--bd)", marginTop: 6 }} />
                : <span className="mu2">Belum ada gambar.</span>}
              <small>Versi: {popupVersion(c)}</small></div>
            <div className="fr">
              <label className="fr">Unggah gambar baru
                <input className="fi" type="file" name="image" accept="image/jpeg,image/png,image/webp" />
                <small>JPG, PNG, atau WebP, maksimal 3 MB. Lebar otomatis dibatasi 1080 px dan diubah ke WebP. Rasio vertikal (misalnya 4:5) paling pas di layar HP.</small></label>
              {c.image && <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}><input type="checkbox" name="remove_image" />Hapus gambar (abaikan bila mengunggah yang baru)</label>}
            </div>
            <label className="fr">URL tujuan saat gambar diklik
              <input className="fi" name="link" defaultValue={c.link} placeholder="/harga#pengguna-baru atau https://..." maxLength={300} />
              <small>Awali dengan / untuk halaman situs ini, atau https:// untuk situs lain (dibuka di tab baru). Kosongkan bila gambar tidak perlu bisa diklik.</small></label>
            <label className="fr">Teks alternatif gambar
              <input className="fi" name="alt" defaultValue={c.alt} maxLength={200} />
              <small>Dibaca pembaca layar. Ringkas isi gambar, termasuk harga yang tertulis.</small></label>
          </div>
        </div>
        <button className="btn pri" type="submit">Simpan popup</button>
      </form>
    </>
  );
}
