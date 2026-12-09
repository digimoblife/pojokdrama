"use client";
import { Suspense, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/* Umpan balik klik untuk seluruh tombol (situs dan admin):
   1. Tekan: tombol mengecil sebentar (CSS :active) dan memancarkan cincin saat diklik.
   2. Kirim formulir: tombol pengirim menampilkan spinner dan tidak bisa diklik lagi sampai halaman berganti
      (mencegah klik ganda, misalnya membuat dua order). Spinner dihentikan otomatis setelah 8 detik.
   Gaya ada di extra.css (.fx-click, .fx-loading). Menghormati prefers-reduced-motion. */

const CLICKABLE = "button, .btn, .ni, [role='button'], summary";
const MAX_LOADING_MS = 8000;

function clearLoading() {
  document.querySelectorAll(".fx-loading").forEach((el) => { el.classList.remove("fx-loading"); el.removeAttribute("aria-busy"); });
}

function Reset() {
  const path = usePathname(), qs = useSearchParams().toString();
  // Halaman atau query berganti (termasuk redirect dengan ?ok=...): hentikan semua spinner.
  useEffect(() => { clearLoading(); }, [path, qs]);
  return null;
}

export function ClickFeedback() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest<HTMLElement>(CLICKABLE);
      if (!el || el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true" || el.classList.contains("fx-loading")) return;
      el.classList.remove("fx-click");
      void el.offsetWidth; // mulai ulang animasi bila diklik berturut-turut
      el.classList.add("fx-click");
      el.addEventListener("animationend", () => el.classList.remove("fx-click"), { once: true });
    };
    const onSubmit = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement;
      const btn = e.submitter ?? form.querySelector<HTMLElement>("button[type=submit], button:not([type]), input[type=submit]");
      if (!(btn instanceof HTMLElement) || btn.classList.contains("fx-loading")) return;
      btn.classList.add("fx-loading");
      btn.setAttribute("aria-busy", "true");
      setTimeout(() => { btn.classList.remove("fx-loading"); btn.removeAttribute("aria-busy"); }, MAX_LOADING_MS);
    };
    const onPageShow = () => clearLoading(); // kembali dengan tombol Back
    document.addEventListener("click", onClick);
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);
  return <Suspense fallback={null}><Reset /></Suspense>;
}
