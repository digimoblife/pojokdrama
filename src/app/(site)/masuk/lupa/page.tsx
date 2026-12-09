import type { Metadata } from "next";
import Link from "next/link";
import { requestReset } from "../actions";

export const metadata: Metadata = { title: "Lupa password", robots: { index: false } };

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Lupa({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const sent = one(sp.sent) === "1", err = one(sp.err), email = one(sp.email).slice(0, 200);
  return (
    <div className="container" style={{ display: "grid", placeItems: "center", padding: "36px 0" }}>
      <div className="modal" style={{ maxWidth: 420 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-.02em" }}>Lupa password</h1>
        {sent ? (
          <>
            <p className="sub">Jika <b>{email}</b> terdaftar, kami sudah mengirim tautan untuk membuat password baru. Tautan berlaku 60 menit. Periksa juga folder spam.</p>
            <p className="sub">Akun yang dibuat lewat Google tidak memakai password: masuk dengan tombol Lanjut dengan Google.</p>
            <div className="acts"><Link className="btn pri lg" href="/masuk">Kembali ke halaman masuk</Link></div>
          </>
        ) : (
          <>
            <p className="sub">Masukkan email akunmu. Kami akan mengirim tautan untuk membuat password baru.</p>
            {err && <p role="alert" className="ferr">{err}</p>}
            <form action={requestReset}>
              <label className="fld">Email<input name="email" type="email" required defaultValue={email} placeholder="nama@email.com" autoComplete="email" /></label>
              <div className="acts"><button className="btn pri lg" type="submit">Kirim tautan reset</button></div>
            </form>
            <p className="mu" style={{ marginTop: 12, fontSize: 13 }}><Link href="/masuk" style={{ color: "var(--ln)", fontWeight: 600 }}>Kembali ke halaman masuk</Link></p>
          </>
        )}
      </div>
    </div>
  );
}
