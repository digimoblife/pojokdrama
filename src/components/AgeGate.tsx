import Link from "next/link";
import { confirmAge } from "@/app/(site)/umur/actions";

/** Gerbang usia untuk konten 18+. Isi konten tidak dirender sama sekali sebelum pengunjung mengonfirmasi. */
export function AgeGate({ next }: { next: string }) {
  return (
    <div className="container">
      <div className="agegate" role="alertdialog" aria-labelledby="ag-h" aria-describedby="ag-p">
        <div className="agebadge" aria-hidden="true">18+</div>
        <h1 id="ag-h">Konten khusus dewasa</h1>
        <p id="ag-p" className="mu">Bagian ini berisi tontonan untuk penonton berusia 18 tahun ke atas. Dengan melanjutkan, kamu menyatakan bahwa usiamu sudah 18 tahun atau lebih dan bahwa menonton konten ini diperbolehkan di tempatmu.</p>
        <form action={confirmAge} className="ageacts">
          <input type="hidden" name="next" value={next} />
          <button className="btn pri lg" type="submit">Saya 18 tahun atau lebih</button>
          <Link className="btn gh lg" href="/">Kembali ke beranda</Link>
        </form>
      </div>
    </div>
  );
}
