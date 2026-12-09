import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/user-auth";
import { getSettings } from "@/lib/settings";
import { loginUser, registerUser } from "./actions";
import { googleConfigured } from "@/lib/google";

export const metadata: Metadata = { title: "Masuk atau daftar", robots: { index: false } };
export const dynamic = "force-dynamic";

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Masuk({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const next = one(sp.next).startsWith("/") && !one(sp.next).startsWith("//") ? one(sp.next) : "/";
  if (await getUser()) redirect(next);
  const daftar = one(sp.tab) === "daftar";
  const err = one(sp.err), ok = one(sp.ok), email = one(sp.email);
  const google = googleConfigured();
  const quota = (await getSettings())["quota.free_per_day"];
  const tabHref = (t: string) => { const q = new URLSearchParams({ ...(t === "daftar" ? { tab: "daftar" } : {}), ...(next !== "/" ? { next } : {}) }).toString(); return q ? `/masuk?${q}` : "/masuk"; };

  return (
    <div className="container" style={{ display: "grid", placeItems: "center", padding: "36px 0" }}>
      <div className="modal" style={{ maxWidth: 420 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-.02em" }}>{daftar ? "Buat akun gratis" : "Masuk ke PojokDrama"}</h1>
        <p className="sub">{daftar ? `Dapatkan ${quota} kuota per hari, riwayat tonton, dan favorit.` : "Lanjutkan tontonanmu."}</p>
        <div className="tabs" role="tablist">
          <Link role="tab" aria-selected={!daftar} className={`tb ${daftar ? "" : "on"}`} href={tabHref("masuk")} replace>Masuk</Link>
          <Link role="tab" aria-selected={daftar} className={`tb ${daftar ? "on" : ""}`} href={tabHref("daftar")} replace>Daftar</Link>
        </div>
        {err && <p role="alert" className="ferr">{err}</p>}
        {ok && <p role="status" className="fok">{ok}</p>}
        <form action={daftar ? registerUser : loginUser}>
          <input type="hidden" name="next" value={next} />
          {daftar && <label className="fld">Nama<input name="name" required minLength={2} maxLength={60} placeholder="Nama panggilan" autoComplete="nickname" /></label>}
          <label className="fld">Email<input name="email" type="email" required defaultValue={email} placeholder="nama@email.com" autoComplete="email" /></label>
          <label className="fld">Password<input name="password" type="password" required minLength={daftar ? 8 : 1} placeholder={daftar ? "Minimal 8 karakter" : ""} autoComplete={daftar ? "new-password" : "current-password"} /></label>
          {!daftar && <p style={{ marginTop: 8, fontSize: 13 }}><Link href="/masuk/lupa" style={{ color: "var(--ln)", fontWeight: 600 }}>Lupa password?</Link></p>}
          <div className="acts"><button className="btn pri lg" type="submit">{daftar ? "Daftar" : "Masuk"}</button></div>
        </form>
        {google && (
          <>
            <div className="or">atau</div>
            <div className="acts" style={{ marginTop: 10 }}>
              <a className="btn gh lg" href={`/api/auth/google${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`}>
                <svg className="i gmark" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.2 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z" />
                </svg>
                Lanjut dengan Google
              </a>
            </div>
          </>
        )}
        {daftar && <p className="mu" style={{ marginTop: 12, fontSize: 12 }}>Dengan mendaftar kamu menyetujui <Link href="/info/syarat" style={{ color: "var(--ln)" }}>Syarat Layanan</Link> dan <Link href="/info/privasi" style={{ color: "var(--ln)" }}>Kebijakan Privasi</Link>.</p>}
      </div>
    </div>
  );
}
