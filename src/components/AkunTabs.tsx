"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./Icon";

const TABS = [["/akun/riwayat", "Riwayat", "clock"], ["/akun/favorit", "Favorit", "heart"], ["/akun/transaksi", "Riwayat Transaksi", "receipt"]] as const;

export function AkunTabs() {
  const path = usePathname();
  return (
    <nav className="ptabs" aria-label="Bagian profil">
      {TABS.map(([h, l, i]) => <Link key={h} href={h} className={path === h ? "on" : ""} aria-current={path === h ? "page" : undefined}><Icon name={i} />{l}</Link>)}
    </nav>
  );
}
