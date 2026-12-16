"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/* Popup promo pengguna baru berisi gambar. Muncul sekali per 24 jam (setelah ditutup), hanya untuk tamu dan pengguna yang
   belum pernah membeli (promo dari /api/me), dan tidak di halaman bayar, akun, atau saat menonton. */

const KEY = "promo.popup.until";
const HIDE = ["/harga", "/masuk", "/bayar", "/akun", "/series", "/film", "/info"];
const DAY = 24 * 3600e3;

export function PromoPopup() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const skip = HIDE.some((p) => path === p || path.startsWith(p + "/"));

  useEffect(() => {
    if (skip) return;
    try { if (Number(localStorage.getItem(KEY)) > Date.now()) return; } catch {}
    let live = true;
    const t = setTimeout(() => {
      fetch("/api/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => { if (live && d?.promo) setOpen(true); }).catch(() => {});
    }, 1500);
    return () => { live = false; clearTimeout(t); };
  }, [skip]);

  const close = () => { setOpen(false); try { localStorage.setItem(KEY, String(Date.now() + DAY)); } catch {} };

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [open]);

  if (!open || skip) return null;
  return (
    <div className="popback" onClick={close}>
      <div className="popbox" role="dialog" aria-modal="true" aria-label="Promo spesial untuk pengguna baru" onClick={(e) => e.stopPropagation()}>
        <button ref={closeRef} className="popx" type="button" onClick={close} aria-label="Tutup promo">×</button>
        <Link href="/harga#pengguna-baru" onClick={close}>
          {/* Gambar promo sudah WebP dan hanya dimuat saat popup tampil, jadi next/image tidak diperlukan. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/promo-pengguna-baru.webp" width={1122} height={1402} alt="Promo spesial pengguna baru PojokDrama: pilih paket Premium 30 hari, 90 hari, atau Lifetime. Lihat pilihan paket di pojokdrama.com" />
        </Link>
      </div>
    </div>
  );
}
