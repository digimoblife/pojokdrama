"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { parseAll, useProgRaw } from "@/lib/progress";

export type Ep = { n: number; href: string; state: "unreleased" | "free" | "prem" };

/* Daftar episode. Halaman serialnya di-cache untuk semua pengunjung, jadi status premium diambil di klien:
   pengguna premium tidak melihat gembok dan label "khusus premium". */
export function EpisodeList({ items, cur, titleId }: { items: Ep[]; cur: number; titleId: number }) {
  const [premium, setPremium] = useState(false);
  const raw = useProgRaw();
  const done = parseAll(raw)[titleId]?.done ?? [];
  useEffect(() => {
    let live = true;
    const load = () => fetch("/api/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (live && d) setPremium(d.role === "premium"); }).catch(() => {});
    load();
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pd:me", load);
    return () => { live = false; document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("pd:me", load); };
  }, []);

  return (
    <div className="eps">
      {items.map(({ n, href, state }) => {
        if (state === "unreleased") return <button key={n} className="ep lock" disabled title="Belum tayang">{n}</button>;
        const locked = state === "prem" && !premium;
        return (
          <Link key={n} href={href} className={`ep ${locked ? "prem" : ""} ${n === cur ? "on" : ""} ${done.includes(n) ? "seen" : ""}`} aria-current={n === cur ? "true" : undefined}
            title={locked ? "Khusus premium" : undefined} aria-label={locked ? `Episode ${n}, khusus premium` : done.includes(n) ? `Episode ${n}, sudah ditonton` : undefined}>
            {n}{locked && <Icon name="lock" />}
          </Link>
        );
      })}
    </div>
  );
}
