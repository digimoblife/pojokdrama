"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Icon } from "./Icon";
import { SearchBox } from "./SearchBox";
import { CATEGORIES } from "@/db/schema";

type Counts = Record<string, number>;

export function Logo() {
  return (
    <Link className="logo" href="/">
      <svg className="mark" viewBox="0 0 64 64" aria-hidden="true">
        <path className="mb" d="M18 2H46A16 16 0 0 1 62 18V46A16 16 0 0 1 46 62H20L2 44V18A16 16 0 0 1 18 2Z" />
        <path className="mf" d="M2 44L20 62V44Z" />
        <path className="mp" d="M28 17V39L45 28Z" />
      </svg>
      <span>Pojok<b>Drama</b></span>
    </Link>
  );
}

function toggleTheme() {
  const el = document.documentElement;
  const next = el.dataset.theme === "dark" ? "light" : "dark";
  el.dataset.theme = next;
  try { localStorage.setItem("theme", next); } catch {}
}

type MeNav = { ticketUnread?: number; promo?: { from: number } | null; user: { name: string; premium: boolean; lifetime: boolean; premiumUntil: string | null } | null };

function premInfo(u: NonNullable<MeNav["user"]>) {
  if (u.lifetime) return "Premium Lifetime";
  const days = u.premiumUntil ? Math.max(1, Math.ceil((new Date(u.premiumUntil).getTime() - Date.now()) / 86400e3)) : 0;
  return `Premium · sisa ${days} hari`;
}

export function Nav({ counts }: { counts: Counts }) {
  const path = usePathname();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [me, setMe] = useState<MeNav | null>(null);

  // Status login diambil di klien supaya halaman publik tetap bisa di-cache (ISR).
  useEffect(() => {
    let live = true;
    const load = () => fetch("/api/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => { if (live && d) setMe(d); }).catch(() => {});
    load();
    // Muat ulang saat tab kembali aktif (misalnya setelah bayar di tab lain) atau saat halaman memintanya (PendingRefresh).
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", load);
    window.addEventListener("pd:me", load);
    return () => { live = false; document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("pageshow", load); window.removeEventListener("pd:me", load); };
  }, [path]);

  // Tutup menu dan pencarian saat pindah halaman (menyesuaikan state saat render, bukan di effect).
  const [prevPath, setPrevPath] = useState(path);
  if (prevPath !== path) { setPrevPath(path); setMenu(false); setSearchOpen(false); }
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { setMenu(false); setSearchOpen(false); } };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, []);

  const goSearch = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get("q") ?? "").trim();
    setSearchOpen(false);
    router.push(q ? `/katalog?q=${encodeURIComponent(q)}` : "/katalog");
  };

  return (
    <>
      <header className="top">
        <div className="container nav">
          <Logo />
          <nav className="links" aria-label="Utama">
            <Link href="/" className={path === "/" ? "on" : ""}>Beranda</Link>
            <button className={`lk ${menu || path === "/katalog" ? "on" : ""}`} aria-expanded={menu} aria-haspopup="true" onClick={() => setMenu((m) => !m)}>
              Kategori<Icon name="chev" />
            </button>
            <Link href="/harga" className={`prem ${path === "/harga" ? "on" : ""}`}><Icon name="crown" />Premium</Link>
          </nav>
          <form className="search" role="search" onSubmit={goSearch}>
            <Icon name="search" />
            <Suspense fallback={<input name="q" placeholder="Cari judul drama atau film" />}><SearchBox id="q" /></Suspense>
          </form>
          <div className="right">
            {me?.user ? (
              <>
                {me.user.premium
                  ? <span className="badge b-pre navb" title={premInfo(me.user)}><Icon name="crown" /><span className="hm">{premInfo(me.user)}</span></span>
                  : <Link className="badge b-pre upb hl" href="/harga"><Icon name="crown" />{me.promo ? `Premium mulai Rp ${me.promo.from.toLocaleString("id-ID")}` : "Belum berlangganan Premium"}</Link>}
                <Link className="avatar" href="/akun" aria-label="Profil">{me.user.name.charAt(0).toUpperCase()}</Link>
              </>
            ) : (
              <Link className="btn pri" href={path.startsWith("/masuk") || path.startsWith("/_") ? "/masuk" : `/masuk?next=${encodeURIComponent(path)}`}>Masuk</Link>
            )}
            <Link className="iconbtn premm" href="/harga" aria-label="Premium"><Icon name="crown" /></Link>
            <button className="iconbtn" onClick={toggleTheme} aria-label="Ganti tema">
              <span className="ti ti-sun"><Icon name="sun" /></span><span className="ti ti-moon"><Icon name="moon" /></span>
            </button>
          </div>
        </div>
      </header>

      {menu && (
        <>
          <div className="mback" onClick={() => setMenu(false)} />
          <div className="mega" role="menu" aria-label="Kategori">
            <div className="container"><div className="mg">
              {CATEGORIES.map((c) => (
                <Link key={c} className="mi" role="menuitem" href={`/katalog?kategori=${encodeURIComponent(c)}`}>
                  <span>{c}</span><small>{(counts[c] ?? 0).toLocaleString("id-ID")}</small>
                </Link>
              ))}
            </div></div>
          </div>
        </>
      )}

      {searchOpen && (
        <div className="ovl" onClick={(e) => e.target === e.currentTarget && setSearchOpen(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="Cari judul">
            <button className="x" aria-label="Tutup" onClick={() => setSearchOpen(false)}><Icon name="x" /></button>
            <h2>Cari judul</h2>
            <form onSubmit={goSearch}>
              <label className="fld">Judul drama atau film
                <Suspense fallback={<input name="q" />}><SearchBox id="qm" autoFocus onDone={() => setSearchOpen(false)} /></Suspense>
              </label>
              <div className="acts"><button className="btn pri lg" type="submit">Cari</button></div>
            </form>
          </div>
        </div>
      )}

      <nav className="bn five" aria-label="Navigasi bawah">
        <Link href="/" className={path === "/" ? "on" : ""}><Icon name="home" />Beranda</Link>
        <button className={menu ? "on" : ""} onClick={() => setMenu((m) => !m)}><Icon name="grid" />Kategori</button>
        <button onClick={() => setSearchOpen(true)}><Icon name="search" />Cari</button>
        <Link href={me?.user ? "/akun/favorit" : "/masuk?next=%2Fakun%2Ffavorit"} className={path.startsWith("/akun/favorit") ? "on" : ""}><Icon name="heart" />Favorit</Link>
        {me?.user
          ? <Link href="/akun" className={path.startsWith("/akun") && !path.startsWith("/akun/favorit") ? "on" : ""}><Icon name="user" />Akun{(me.ticketUnread ?? 0) > 0 && <span className="dotn" aria-label="Ada balasan tiket" />}</Link>
          : <Link href="/masuk" className={path === "/masuk" ? "on" : ""}><Icon name="user" />Masuk</Link>}
      </nav>
    </>
  );
}
