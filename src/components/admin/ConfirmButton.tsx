"use client";

/** Tombol kirim form yang meminta konfirmasi dulu (untuk tindakan yang tidak bisa dibatalkan). */
export function ConfirmButton({ message, className = "btn gh", children, title }: { message: string; className?: string; children: React.ReactNode; title?: string }) {
  return (
    <button className={className} type="submit" title={title} onClick={(e) => { if (!window.confirm(message)) e.preventDefault(); }}>
      {children}
    </button>
  );
}
