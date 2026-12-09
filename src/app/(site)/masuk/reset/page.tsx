import type { Metadata } from "next";
import Link from "next/link";
import { doReset } from "../actions";
import { findReset } from "@/lib/reset";

// Token ada di URL: jangan kirim lewat Referer ke situs lain, jangan diindeks.
export const metadata: Metadata = { title: "Buat password baru", robots: { index: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Reset({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const token = one(sp.token), err = one(sp.err);
  const valid = !one(sp.invalid) && token ? !!(await findReset(token)) : false;
  return (
    <div className="container" style={{ display: "grid", placeItems: "center", padding: "36px 0" }}>
      <div className="modal" style={{ maxWidth: 420 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-.02em" }}>Buat password baru</h1>
        {!valid ? (
          <>
            <p className="sub">Tautan ini tidak valid, sudah dipakai, atau sudah kedaluwarsa (berlaku 60 menit). Minta tautan baru.</p>
            <div className="acts"><Link className="btn pri lg" href="/masuk/lupa">Minta tautan baru</Link></div>
          </>
        ) : (
          <>
            <p className="sub">Setelah disimpan, semua perangkat yang sedang masuk akan dikeluarkan.</p>
            {err && <p role="alert" className="ferr">{err}</p>}
            <form action={doReset}>
              <input type="hidden" name="token" value={token} />
              <label className="fld">Password baru<input name="password" type="password" required minLength={8} placeholder="Minimal 8 karakter" autoComplete="new-password" /></label>
              <label className="fld">Ulangi password baru<input name="password2" type="password" required minLength={8} autoComplete="new-password" /></label>
              <div className="acts"><button className="btn pri lg" type="submit">Simpan password</button></div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
