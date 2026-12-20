import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Scroller } from "./Scroller";
import { posterSub, titleHref, type TitleCard } from "@/lib/titles";

/** `priority`: gambar utama di atas layar (poster hero). Dimuat langsung dengan prioritas tinggi, bukan lazy,
    karena gambar inilah kandidat LCP di desktop. */
export function Poster({ t, rank, ep, priority }: { t: TitleCard; rank?: number; ep?: number; priority?: boolean }) {
  return (
    <Link className="poster" href={titleHref(t, ep)} style={{ "--h": t.hue } as CSSProperties}>
      <div className={`pimg${t.poster ? " has" : ""}`}>
        {t.poster
          // eslint-disable-next-line @next/next/no-img-element -- sudah WebP 400x600 dari server kita
          ? <img src={t.poster} alt={`Poster ${t.title}`} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : undefined} decoding={priority ? "sync" : "async"} width={400} height={600} />
          : <span className="big" aria-hidden="true">{t.title.charAt(0)}</span>}
        <div className="ptag">
          {t.type === "film" && <span className="badge b-neu">Film</span>}
          {t.type === "series" && t.seriesState === "ongoing" && <span className="badge b-ok">Ongoing</span>}
          {t.isNew && <span className="badge b-pk">Baru</span>}
        </div>
        {rank ? <span className="rank">#{rank}</span> : null}
        {!t.poster && <span className="nm">{t.title}</span>}
      </div>
      <div className="pmeta"><h3>{t.title}</h3><p>{posterSub(t)}</p></div>
    </Link>
  );
}

export function Row({ title, href, children }: { title: string; href?: string; children: ReactNode }) {
  // Baris tanpa judul (mis. kategori yang belum punya isi) tidak ditampilkan.
  if (Array.isArray(children) && children.length === 0) return null;
  return (
    <section className="row">
      <div className="rowhead">
        <h2>{title}</h2>
        {href && <Link href={href}>Lihat semua</Link>}
      </div>
      <Scroller>{children}</Scroller>
    </section>
  );
}
