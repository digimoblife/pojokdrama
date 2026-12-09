import { ADMIN_PATH, requireAdmin } from "@/lib/admin-auth";
import { CsvCleaner } from "@/components/admin/CsvCleaner";

export default async function CleanCsvPage() {
  await requireAdmin();
  return (
    <>
      <div className="pgh"><div><h1>Rapikan CSV</h1><p>Samakan kolom dengan templat impor dan ubah format URL video, lalu unduh hasilnya untuk diimpor.</p></div>
        <div className="tools"><a className="btn gh" href={`${ADMIN_PATH}/katalog/impor`}>Kembali ke impor</a></div></div>
      <div className="note">
        <b>Aturan URL video 480 dan 720</b>
        <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
          <li>Bila sumber hanya punya satu URL (atau URL sama di kedua kolom), hanya satu kolom yang diisi.</li>
          <li>Format diubah, contoh: <code>https://hls.drakor.cc/bogor/www/vod2/sb3.drakor.cc/480p/xxx.mp4/mono.m3u8</code> menjadi <code>http://sb3.drakor.cc/480p/xxx.mp4</code>. URL <code>/files/</code> masuk kolom 720.</li>
          <li>URL dengan pola lain hanya dibuang <code>/mono.m3u8</code>-nya dan diberi tanda perhatian.</li>
        </ul>
      </div>
      <CsvCleaner />
    </>
  );
}
