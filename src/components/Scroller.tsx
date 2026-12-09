"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/** Baris poster yang bisa digeser: scrollbar bawaan disembunyikan, diganti tombol panah (desktop),
    pudar di tepi, dan indikator posisi tipis. Di HP tetap geser dengan jari. */
export function Scroller({ children }: { children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  const [s, setS] = useState({ start: true, end: true, thumb: 100, pos: 0 });

  const measure = useCallback(() => {
    const n = el.current;
    if (!n) return;
    const max = n.scrollWidth - n.clientWidth;
    const ratio = n.scrollWidth ? n.clientWidth / n.scrollWidth : 1;
    const thumb = Math.max(12, Math.min(100, ratio * 100));
    const pos = max > 0 ? (n.scrollLeft / max) * (100 - thumb) : 0;
    setS({ start: n.scrollLeft <= 2, end: max <= 2 || n.scrollLeft >= max - 2, thumb, pos });
  }, []);

  useEffect(() => {
    const n = el.current;
    if (!n) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(n);
    return () => ro.disconnect();
  }, [measure]);

  const go = (dir: 1 | -1) => {
    const n = el.current;
    if (!n) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    n.scrollBy({ left: dir * n.clientWidth * 0.85, behavior: calm ? "auto" : "smooth" });
  };

  const scrollable = !(s.start && s.end);
  return (
    <div className="sc" data-start={s.start} data-end={s.end}>
      <div className="scroller" ref={el} onScroll={measure}>{children}</div>
      {scrollable && (
        <>
          <button type="button" className="scn prev" onClick={() => go(-1)} disabled={s.start} aria-label="Geser ke kiri" tabIndex={-1}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="15 6 9 12 15 18" /></svg>
          </button>
          <button type="button" className="scn next" onClick={() => go(1)} disabled={s.end} aria-label="Geser ke kanan" tabIndex={-1}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="9 6 15 12 9 18" /></svg>
          </button>
          <div className="scb" aria-hidden="true"><i style={{ width: `${s.thumb}%`, left: `${s.pos}%` }} /></div>
        </>
      )}
    </div>
  );
}
