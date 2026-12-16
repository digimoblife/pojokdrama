"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Icon } from "../Icon";
import { Logo } from "../Nav";

const ITEMS = [
  { href: "", label: "Ringkasan", icon: "grid", exact: true },
  { href: "/analitik", label: "Analitik", icon: "bar" },
  { href: "/pengguna", label: "Pengguna", icon: "users" },
  { href: "/katalog", label: "Katalog", icon: "film" },
  { href: "/katalog/impor", label: "Impor katalog", icon: "upload" },
  { href: "/integrasi", label: "Integrasi API", icon: "gear" },
  { href: "/transaksi", label: "Transaksi", icon: "receipt" },
  { href: "/tiket", label: "Tiket", icon: "receipt", badge: "tickets" },
  { href: "/video", label: "Video bermasalah", icon: "alert", badge: "problems" },
  { href: "/paket", label: "Paket & harga", icon: "gear" },
  { href: "/pembayaran", label: "Pembayaran", icon: "gear" },
  { href: "/popup", label: "Popup promo", icon: "gear" },
  { href: "/seo", label: "SEO", icon: "search" },
  { href: "/pengaturan", label: "Pengaturan", icon: "shield" },
];

export function AdminShell({ base, name, problems, tickets, logout, children }: {
  base: string; name: string; problems: number; tickets: number; logout: () => Promise<void>; children: React.ReactNode;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [last, setLast] = useState(path);
  if (last !== path) { setLast(path); setOpen(false); }

  // Menu paling spesifik yang cocok dengan alamat saat ini.
  const full = ITEMS.map((i) => base + i.href);
  const active = full.filter((h) => path === h || (h !== base && path.startsWith(h + "/"))).sort((a, b) => b.length - a.length)[0];

  return (
    <div className="aw">
      <aside className={`as${open ? " open" : ""}`} aria-label="Menu admin">
        <div className="logo-wrap" style={{ padding: "4px 8px 14px", display: "flex", alignItems: "center", gap: 6 }}>
          <Logo /><span className="adtag">Admin</span>
        </div>
        <h6>Menu</h6>
        {ITEMS.map((i) => {
          const h = base + i.href;
          return (
            <Link key={i.href} href={h} className={`ni${h === active ? " on" : ""}`} aria-current={h === active ? "page" : undefined}>
              <Icon name={i.icon} />{i.label}
              {i.badge === "problems" && problems > 0 && <span className="n">{problems}</span>}
              {i.badge === "tickets" && tickets > 0 && <span className="n">{tickets}</span>}
            </Link>
          );
        })}
        <div className="sp" />
        <a className="ni" href="/" target="_blank" rel="noopener"><Icon name="chev" />Lihat situs</a>
      </aside>
      <div className={`scrim${open ? " open" : ""}`} onClick={() => setOpen(false)} />
      <div className="ab">
        <header className="at">
          <button className="btn gh burger" aria-label="Buka menu" onClick={() => setOpen(true)}><Icon name="menu" /></button>
          <span style={{ fontWeight: 700, fontSize: 14 }}>{name}</span>
          <form action={logout} className="sitesel">
            <button className="btn gh" type="submit"><Icon name="out" />Keluar</button>
          </form>
        </header>
        <main className="am">{children}</main>
      </div>
    </div>
  );
}
