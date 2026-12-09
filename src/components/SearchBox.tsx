"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "./Icon";

type Sg = { id: number; href: string; title: string; poster: string | null; sub: string };
const KEY = "pd_recent";

const readRecent = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) || "[]").slice(0, 6); } catch { return []; } };
export function rememberSearch(q: string) {
  const v = q.trim();
  if (v.length < 2) return;
  try { localStorage.setItem(KEY, JSON.stringify([v, ...readRecent().filter((x) => x.toLowerCase() !== v.toLowerCase())].slice(0, 6))); } catch {}
}

/** Kotak cari dengan saran judul (setelah jeda mengetik) dan riwayat pencarian saat masih kosong. */
export function SearchBox({ id, autoFocus, onDone }: { id: string; autoFocus?: boolean; onDone?: () => void }) {
  const params = useSearchParams();
  const router = useRouter();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Sg[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [cur, setCur] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const list = useId();
  const term = q.trim();

  useEffect(() => {
    if (term.length < 2) return;
    const ac = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ac.signal }).then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (d) { setItems(d.items ?? []); setCur(-1); } }).catch(() => {});
    }, 200);
    return () => { clearTimeout(t); ac.abort(); };
  }, [term]);

  useEffect(() => {
    const away = (e: Event) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, []);

  const go = (href: string, remember?: string) => {
    if (remember) rememberSearch(remember);
    setOpen(false); onDone?.();
    router.push(href);
  };
  const showRecent = open && term.length < 2 && recent.length > 0;
  const showSg = open && term.length >= 2;
  // Baris terakhir pada saran: "Lihat semua hasil".
  const rows = showSg ? items.length + 1 : showRecent ? recent.length : 0;

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" && rows) { e.preventDefault(); setCur((c) => (c + 1) % rows); }
    else if (e.key === "ArrowUp" && rows) { e.preventDefault(); setCur((c) => (c <= 0 ? rows - 1 : c - 1)); }
    else if (e.key === "Enter" && cur >= 0) {
      e.preventDefault();
      if (showSg) { if (cur < items.length) go(items[cur].href, term); else go(`/katalog?q=${encodeURIComponent(term)}`, term); }
      else if (showRecent) go(`/katalog?q=${encodeURIComponent(recent[cur])}`, recent[cur]);
    } else if (e.key === "Escape") setOpen(false);
  };

  return (
    <div className="sbx" ref={box} onSubmitCapture={() => rememberSearch(q)}>
      <label className="sr" htmlFor={id}>Cari judul</label>
      <input id={id} name="q" placeholder="Cari judul drama atau film" value={q} autoFocus={autoFocus} autoComplete="off" enterKeyHint="search"
        role="combobox" aria-expanded={showSg || showRecent} aria-controls={list} aria-autocomplete="list"
        onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
        onFocus={() => { setRecent(readRecent()); setOpen(true); }} />
      {(showSg || showRecent) && (
        <div className="sgs" id={list} role="listbox">
          {showRecent && (
            <>
              <div className="sgh">Pencarian terakhir<button type="button" onClick={() => { try { localStorage.removeItem(KEY); } catch {} setRecent([]); }}>Hapus</button></div>
              {recent.map((r, i) => (
                <button key={r} type="button" role="option" aria-selected={i === cur} className={`sgi${i === cur ? " on" : ""}`} onClick={() => go(`/katalog?q=${encodeURIComponent(r)}`, r)}>
                  <Icon name="clock" /><span>{r}</span>
                </button>
              ))}
            </>
          )}
          {showSg && (
            <>
              {items.map((t, i) => (
                <button key={t.id} type="button" role="option" aria-selected={i === cur} className={`sgi${i === cur ? " on" : ""}`} onClick={() => go(t.href, term)}>
                  {t.poster
                    // eslint-disable-next-line @next/next/no-img-element -- poster WebP dari server kita
                    ? <img src={t.poster} alt="" width={34} height={50} loading="lazy" />
                    : <span className="sph" aria-hidden="true">{t.title.charAt(0)}</span>}
                  <span>{t.title}<small>{t.sub}</small></span>
                </button>
              ))}
              <button type="button" role="option" aria-selected={cur === items.length} className={`sgi sgall${cur === items.length ? " on" : ""}`} onClick={() => go(`/katalog?q=${encodeURIComponent(term)}`, term)}>
                <Icon name="search" /><span>Lihat semua hasil “{term}”</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
