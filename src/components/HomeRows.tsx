"use client";
import Link from "next/link";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Icon } from "./Icon";
import { Scroller } from "./Scroller";
import { clearProg, parseAll, readAll, useProgRaw, type Prog } from "@/lib/progress";

type Item = { id: number; slug: string; type: "film" | "series"; title: string; poster: string | null; hue: number; ep: number; pos: number; dur: number; ts: number };
type Mini = { id: number; href: string; title: string; poster: string | null; hue: number; sub: string };

const mnt = (s: number) => `${Math.max(1, Math.round(s / 60))} mnt`;

function Card({ it }: { it: Item }) {
  const pct = it.dur > 0 ? Math.min(100, Math.max(3, (it.pos / it.dur) * 100)) : it.pos > 0 ? 8 : 0;
  const href = `/${it.type}/${it.slug}${it.type === "series" ? `?ep=${it.ep}&play=1` : "?play=1"}`;
  const sub = it.type === "series" ? `Eps ${it.ep}` : "Film";
  const left = it.dur > 0 && it.pos > 0 ? ` · sisa ${mnt(it.dur - it.pos)}` : it.pos > 0 ? "" : " · mulai";
  return (
    <Link className="poster" href={href} style={{ "--h": it.hue } as CSSProperties}>
      <div className={`pimg${it.poster ? " has" : ""}`}>
        {it.poster
          // eslint-disable-next-line @next/next/no-img-element -- poster WebP dari server kita
          ? <img src={it.poster} alt={`Poster ${it.title}`} loading="lazy" decoding="async" width={400} height={600} />
          : <span className="big" aria-hidden="true">{it.title.charAt(0)}</span>}
        <span className="pplay"><Icon name="play" />Lanjut</span>
        {pct > 0 && <div className="pbar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>}
        {!it.poster && <span className="nm">{it.title}</span>}
      </div>
      <div className="pmeta"><h3>{it.title}</h3><p>{sub}{left}</p></div>
    </Link>
  );
}

/** Gabungan progres di perangkat ini dan riwayat akun (lintas perangkat). Hanya tampil bila ada isinya. */
export function ContinueRow() {
  const raw = useProgRaw();
  const [remote, setRemote] = useState<Item[]>([]);

  useEffect(() => {
    let live = true;
    fetch("/api/continue", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (live && d?.items?.length) setRemote(d.items as Item[]);
    }).catch(() => {});
    return () => { live = false; };
  }, []);

  const items = useMemo(() => {
    const map = new Map<number, Item>();
    for (const p of Object.values(parseAll(raw)) as Prog[]) {
      if (!p.finished && p.ts > 0) map.set(p.id, { id: p.id, slug: p.slug, type: p.type, title: p.title, poster: p.poster, hue: p.hue, ep: p.ep, pos: p.pos, dur: p.dur, ts: p.ts });
    }
    for (const s of remote) {
      const l = map.get(s.id);
      // Yang lebih baru menang; durasi hanya diketahui dari perangkat ini bila episodenya sama.
      if (!l || s.ts > l.ts) map.set(s.id, { ...s, dur: l && l.ep === s.ep ? l.dur : 0 });
    }
    return [...map.values()].sort((a, b) => b.ts - a.ts).slice(0, 12);
  }, [raw, remote]);

  if (!items.length) return null;
  return (
    <section className="row">
      <div className="rowhead">
        <h2>Lanjutkan Menonton</h2>
        <button className="clr" onClick={() => { clearProg(); setRemote([]); }} aria-label="Hapus daftar lanjutkan menonton di perangkat ini">Hapus daftar</button>
      </div>
      <Scroller>{items.map((it) => <Card key={it.id} it={it} />)}</Scroller>
    </section>
  );
}

/** "Mirip yang kamu tonton": berdasarkan judul terakhir yang diputar di perangkat ini. */
export function SimilarRow() {
  const [data, setData] = useState<{ name: string; items: Mini[] } | null>(null);
  useEffect(() => {
    const last = Object.values(readAll()).sort((a, b) => b.ts - a.ts)[0];
    if (!last) return;
    let live = true;
    fetch(`/api/similar?title=${last.id}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (live && d?.items?.length) setData({ name: last.title, items: d.items });
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (!data) return null;
  return (
    <section className="row">
      <div className="rowhead"><h2>Mirip {data.name}</h2></div>
      <Scroller>
        {data.items.map((t) => (
          <Link key={t.id} className="poster" href={t.href} style={{ "--h": t.hue } as CSSProperties}>
            <div className={`pimg${t.poster ? " has" : ""}`}>
              {t.poster
                // eslint-disable-next-line @next/next/no-img-element -- poster WebP dari server kita
                ? <img src={t.poster} alt={`Poster ${t.title}`} loading="lazy" decoding="async" width={400} height={600} />
                : <span className="big" aria-hidden="true">{t.title.charAt(0)}</span>}
              {!t.poster && <span className="nm">{t.title}</span>}
            </div>
            <div className="pmeta"><h3>{t.title}</h3><p>{t.sub}</p></div>
          </Link>
        ))}
      </Scroller>
    </section>
  );
}
