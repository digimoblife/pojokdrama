"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "./Icon";

export type Option = { value: string; label: string };

/* Dropdown buatan sendiri (bukan <select> bawaan browser): tombol + daftar ber-ARIA listbox,
   navigasi keyboard (panah, Home/End, Enter, Escape) dan type-ahead. */
/* Dipakai dua cara:
   - terkontrol: value + onChange (filter katalog situs, pemutar);
   - di dalam <form>: name + defaultValue, nilai dikirim lewat input tersembunyi (halaman admin).
   Tanpa label terlihat, beri ariaLabel (atau bungkus dengan <label>). */
export function Select({ label, ariaLabel, name, value, defaultValue, options, onChange, className }: {
  label?: string; ariaLabel?: string; name?: string; value?: string; defaultValue?: string;
  options: Option[]; onChange?: (v: string) => void; className?: string;
}) {
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [act, setAct] = useState(0);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; width: number; maxHeight: number }>({ left: 0, top: 0, width: 0, maxHeight: 300 });
  const buf = useRef({ s: "", t: 0 });
  const [inner, setInner] = useState(defaultValue ?? options[0]?.value ?? "");
  const val = value ?? inner;
  const cur = options.find((o) => o.value === val) ?? options[0];

  function show() {
    const r = btn.current!.getBoundingClientRect();
    const below = innerHeight - r.bottom - 12, above = r.top - 12;
    const width = Math.max(r.width, label ? 170 : 0);
    const left = Math.max(8, Math.min(r.left, innerWidth - width - 8));
    // Buka ke atas bila ruang di bawah sempit (mis. kontrol pemutar di bagian bawah layar).
    if (below < 200 && above > below) setPos({ left, bottom: innerHeight - r.top + 4, width, maxHeight: Math.max(120, Math.min(300, above)) });
    else setPos({ left, top: r.bottom + 4, width, maxHeight: Math.max(120, Math.min(300, below)) });
    setAct(Math.max(0, options.findIndex((o) => o.value === val)));
    setOpen(true);
  }
  function pick(i: number) {
    setOpen(false);
    btn.current?.focus();
    const v = options[i].value;
    if (v === val) return;
    if (value === undefined) setInner(v);
    onChange?.(v);
  }

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!list.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    const close = () => setOpen(false);
    document.addEventListener("pointerdown", down);
    window.addEventListener("resize", close);
    return () => { document.removeEventListener("pointerdown", down); window.removeEventListener("resize", close); };
  }, [open]);

  useEffect(() => {
    if (open) list.current?.children[act]?.scrollIntoView({ block: "nearest" });
  }, [open, act]);

  function onKey(e: React.KeyboardEvent) {
    const k = e.key, L = options.length;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(k)) { e.preventDefault(); show(); }
      return;
    }
    if (k === "ArrowDown") { e.preventDefault(); setAct((a) => Math.min(L - 1, a + 1)); }
    else if (k === "ArrowUp") { e.preventDefault(); setAct((a) => Math.max(0, a - 1)); }
    else if (k === "Home") { e.preventDefault(); setAct(0); }
    else if (k === "End") { e.preventDefault(); setAct(L - 1); }
    else if (k === "Enter" || k === " ") { e.preventDefault(); pick(act); }
    else if (k === "Escape") { e.preventDefault(); setOpen(false); }
    else if (k === "Tab") setOpen(false);
    else if (k.length === 1 && !e.ctrlKey && !e.metaKey) {
      const now = Date.now();
      buf.current.s = (now - buf.current.t < 700 ? buf.current.s : "") + k.toLowerCase();
      buf.current.t = now;
      const names = options.map((o) => o.label.toLowerCase());
      let i = names.findIndex((n, j) => j >= act && n.startsWith(buf.current.s));
      if (i < 0) i = names.findIndex((n) => n.startsWith(buf.current.s));
      if (i >= 0) setAct(i);
    }
  }

  return (
    <div className={`${label ? "sel" : "dd"}${className ? ` ${className}` : ""}`}>
      {label ? <label id={`${id}-n`} htmlFor={`${id}-b`}>{label}</label> : ariaLabel ? <span id={`${id}-n`} className="sr">{ariaLabel}</span> : null}
      {name && <input type="hidden" name={name} value={val} />}
      <button
        id={`${id}-b`} ref={btn} type="button" role="combobox" className="ddb" aria-haspopup="listbox"
        aria-labelledby={label || ariaLabel ? `${id}-n ${id}-v` : undefined}
        aria-expanded={open} aria-controls={open ? `${id}-l` : undefined}
        aria-activedescendant={open ? `${id}-o${act}` : undefined}
        onClick={() => (open ? setOpen(false) : show())} onKeyDown={onKey}
      >
        <span className="t" id={`${id}-v`}>{cur?.label}</span>
        <Icon name="chev" />
      </button>
      {open && (
        <div
          id={`${id}-l`} ref={list} className="ddl" role="listbox" aria-labelledby={`${id}-b`}
          style={{ left: pos.left, top: pos.top, bottom: pos.bottom, minWidth: pos.width, maxHeight: pos.maxHeight }}
          onMouseDown={(e) => e.preventDefault()}
        >
          {options.map((o, i) => (
            <div
              key={o.value} id={`${id}-o${i}`} role="option" aria-selected={o.value === val}
              className={i === act ? "act" : ""} onClick={() => pick(i)} onMouseMove={() => i !== act && setAct(i)}
            >
              <span>{o.label}</span>{o.value === val && <Icon name="check" />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
