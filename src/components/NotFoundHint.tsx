"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

type Hit = { title: string; year: number; href: string };

/** "Maksud kamu …?": kata dari alamat yang tidak ditemukan dicocokkan ke judul lewat pencarian. */
export function NotFoundHint() {
  const path = usePathname();
  const [hit, setHit] = useState<Hit | null>(null);
  useEffect(() => {
    const last = decodeURIComponent(path.split("/").filter(Boolean).pop() ?? "");
    const words = last.split(/[-_+\s]+/).filter((w) => /[a-z]/i.test(w));
    const q = words.join(" ").slice(0, 60);
    if (q.length < 3) return;
    let live = true;
    fetch(`/api/search?q=${encodeURIComponent(q)}`)
      .then((r) => r.json())
      .then((d: { items?: Hit[] }) => { if (live && d.items?.[0]) setHit(d.items[0]); })
      .catch(() => {});
    return () => { live = false; };
  }, [path]);
  if (!hit) return null;
  return (
    <div className="nfmean">
      <span aria-hidden="true">💡</span>
      <span>Maksud kamu <b>{hit.title}</b> ({hit.year})? <Link href={hit.href}>Buka halamannya →</Link></span>
    </div>
  );
}
