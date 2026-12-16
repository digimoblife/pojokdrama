"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { PopupPayload } from "@/lib/popup-core";

/* Popup promo bergambar. Isinya diatur admin (Popup promo) dan datang lewat /api/me, yang sekaligus menentukan siapa yang
   boleh melihatnya. Setelah ditutup tidak muncul lagi selama jeda yang diatur; mengganti gambar atau tujuan (versi baru)
   membuatnya muncul lagi. Tidak tampil di halaman bayar, akun, atau saat menonton. */

const KEY = "promo.popup.closed";
const HIDE = ["/harga", "/masuk", "/bayar", "/akun", "/series", "/film", "/info"];

function closedRecently(v: string): boolean {
  try {
    const [ver, until] = (localStorage.getItem(KEY) ?? "").split(":");
    return ver === v && Number(until) > Date.now();
  } catch { return false; }
}

export function PromoPopup() {
  const path = usePathname();
  const [popup, setPopup] = useState<PopupPayload | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const skip = HIDE.some((p) => path === p || path.startsWith(p + "/"));

  useEffect(() => {
    if (skip) return;
    let live = true;
    const t = setTimeout(() => {
      fetch("/api/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => {
        const p = d?.popup as PopupPayload | null | undefined;
        if (live && p && !closedRecently(p.v)) setPopup(p);
      }).catch(() => {});
    }, 1500);
    return () => { live = false; clearTimeout(t); };
  }, [skip]);

  const close = () => {
    if (popup) { try { localStorage.setItem(KEY, `${popup.v}:${Date.now() + popup.hours * 3600e3}`); } catch {} }
    setPopup(null);
  };

  useEffect(() => {
    if (!popup) return;
    closeRef.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = prev; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [popup]);

  if (!popup || skip) return null;
  // Gambar sudah WebP dan hanya dimuat saat popup tampil, jadi next/image tidak diperlukan.
  // eslint-disable-next-line @next/next/no-img-element
  const img = <img src={popup.image} alt={popup.alt} />;
  return (
    <div className="popback" onClick={close}>
      <div className="popbox" role="dialog" aria-modal="true" aria-label="Promo" onClick={(e) => e.stopPropagation()}>
        <button ref={closeRef} className="popx" type="button" onClick={close} aria-label="Tutup promo">×</button>
        {!popup.link ? img
          : popup.link.startsWith("/") ? <Link href={popup.link} onClick={close}>{img}</Link>
          : <a href={popup.link} target="_blank" rel="noopener noreferrer" onClick={close}>{img}</a>}
      </div>
    </div>
  );
}
