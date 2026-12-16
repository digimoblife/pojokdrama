"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Icon } from "../Icon";
import { Logo } from "../Nav";

type Item = { href: string; label: string; icon: string; exact?: boolean; badge?: "problems" | "tickets" };
const HOME: Item = { href: "", label: "Ringkasan", icon: "grid", exact: true };
const GROUPS: { id: string; label: string; items: Item[] }[] = [
  { id: "konten", label: "Konten", items: [
    { href: "/katalog", label: "Katalog", icon: "film" },
    { href: "/katalog/impor", label: "Impor katalog", icon: "upload" },
    { href: "/video", label: "Video bermasalah", icon: "alert", badge: "problems" },
  ] },
  { id: "bisnis", label: "Pengguna & Bisnis", items: [
    { href: "/pengguna", label: "Pengguna", icon: "users" },
    { href: "/transaksi", label: "Transaksi", icon: "receipt" },
    { href: "/tiket", label: "Tiket", icon: "file", badge: "tickets" },
  ] },
  { id: "monetisasi", label: "Monetisasi", items: [
    { href: "/paket", label: "Paket & harga", icon: "tag" },
    { href: "/pembayaran", label: "Pembayaran", icon: "crown" },
    { href: "/popup", label: "Popup promo", icon: "expand" },
  ] },
  { id: "tumbuh", label: "Pertumbuhan", items: [
    { href: "/analitik", label: "Analitik", icon: "bar" },
    { href: "/seo", label: "SEO", icon: "search" },
  ] },
  { id: "sistem", label: "Sistem", items: [
    { href: "/integrasi", label: "Integrasi API", icon: "tools" },
    { href: "/log", label: "Log aktivitas", icon: "clock" },
    { href: "/pengaturan", label: "Pengaturan", icon: "gear" },
  ] },
];
const ALL: Item[] = [HOME, ...GROUPS.flatMap((g) => g.items)];

export function AdminShell({ base, name, problems, tickets, logout, children }: {
  base: string; name: string; problems: number; tickets: number; logout: () => Promise<void>; children: React.ReactNode;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [last, setLast] = useState(path);

  // Menu paling spesifik yang cocok dengan alamat saat ini.
  const full = ALL.map((i) => base + i.href);
  const active = full.filter((h) => path === h || (h !== base && path.startsWith(h + "/"))).sort((a, b) => b.length - a.length)[0];
  const activeGroup = GROUPS.find((g) => g.items.some((i) => base + i.href === active))?.id;
  // Grup yang berisi halaman aktif selalu terbuka saat pindah halaman; sisanya mengikuti pilihan pengguna.
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(activeGroup ? [activeGroup] : []));
  if (last !== path) {
    setLast(path); setOpen(false);
    if (activeGroup && !openGroups.has(activeGroup)) setOpenGroups(new Set([...openGroups, activeGroup]));
  }
  const toggle = (id: string) => setOpenGroups((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const count = (i: Item) => (i.badge === "problems" ? problems : i.badge === "tickets" ? tickets : 0);
  const link = (i: Item) => {
    const h = base + i.href, n = count(i);
    return (
      <Link key={i.href} href={h} className={`ni${h === active ? " on" : ""}`} aria-current={h === active ? "page" : undefined}>
        <Icon name={i.icon} />{i.label}
        {n > 0 && <span className="n">{n}</span>}
      </Link>
    );
  };

  return (
    <div className="aw">
      <aside className={`as${open ? " open" : ""}`} aria-label="Menu admin">
        <div className="logo-wrap" style={{ padding: "4px 8px 14px", display: "flex", alignItems: "center", gap: 6 }}>
          <Logo /><span className="adtag">Admin</span>
        </div>
        {link(HOME)}
        {GROUPS.map((g) => {
          const isOpen = openGroups.has(g.id);
          const pending = g.items.reduce((sum, i) => sum + count(i), 0);
          return (
            <div className="ng" key={g.id}>
              <button type="button" className={`nh${g.id === activeGroup ? " has" : ""}`} aria-expanded={isOpen} aria-controls={`ng-${g.id}`} onClick={() => toggle(g.id)}>
                <span>{g.label}</span>
                {!isOpen && pending > 0 && <span className="n">{pending}</span>}
                <Icon name="chev" />
              </button>
              {isOpen && <div className="nb" id={`ng-${g.id}`}>{g.items.map(link)}</div>}
            </div>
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
