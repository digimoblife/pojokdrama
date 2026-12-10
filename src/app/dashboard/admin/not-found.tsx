import Link from "next/link";
import { ADMIN_PATH } from "@/lib/admin-auth";

/* Sengaja tanpa data dan tanpa cek sesi: halaman ini sama untuk siapa pun, jadi tidak membocorkan apa-apa
   soal admin. Tautan "Ke dashboard" mengarahkan ke login bila sesi belum ada. */
export default function AdminNotFound() {
  return (
    <div className="adm404">
      <div className="adm404c">
        <div className="adm404n">404</div>
        <h1>Halaman admin tidak ditemukan</h1>
        <p>Alamatnya mungkin salah ketik, atau halaman ini sudah dipindah.</p>
        <div className="adm404a">
          <Link className="btn pri" href={ADMIN_PATH}>Ke dashboard</Link>
          <Link className="btn gh" href={`${ADMIN_PATH}/katalog`}>Katalog</Link>
          <Link className="btn gh" href={`${ADMIN_PATH}/tiket`}>Tiket</Link>
        </div>
      </div>
    </div>
  );
}
