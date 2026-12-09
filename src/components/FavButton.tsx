"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";

/** Tombol favorit. Status diambil di klien supaya halaman judul tetap dapat di-cache. */
export function FavButton({ titleId }: { titleId: number }) {
  const router = useRouter();
  const path = usePathname();
  const [state, setState] = useState<{ fav: boolean; user: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/me?title=${titleId}`, { cache: "no-store" }).then((r) => r.json()).then((d) => setState({ fav: !!d.fav, user: !!d.user })).catch(() => {});
  }, [titleId]);

  async function toggle() {
    if (!state) return;
    if (!state.user) { router.push(`/masuk?next=${encodeURIComponent(path)}`); return; }
    setBusy(true);
    const res = await fetch("/api/fav", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ titleId, on: !state.fav }) }).catch(() => null);
    setBusy(false);
    if (res?.ok) setState({ ...state, fav: (await res.json()).fav });
  }

  const on = !!state?.fav;
  return (
    <button className={`btn gh fav ${on ? "on" : ""}`} onClick={toggle} disabled={busy} aria-pressed={on}>
      <Icon name="heart" />{on ? "Tersimpan di Favorit" : "Tambah ke Favorit"}
    </button>
  );
}
