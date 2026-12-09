import { useSyncExternalStore } from "react";

/** Progres tonton di perangkat (localStorage): dipakai pemutar, baris "Lanjutkan Menonton", dan tanda episode ditonton. */
export type Prog = {
  id: number; slug: string; type: "film" | "series"; title: string; poster: string | null; hue: number;
  ep: number; pos: number; dur: number; ts: number;
  /** Nomor episode yang sudah selesai ditonton (film: [0]). */
  done: number[];
  /** True bila semua yang ada sudah selesai: tidak ditampilkan di "Lanjutkan Menonton". */
  finished?: boolean;
};

const KEY = "pd_prog";
const MAX = 30;

export function parseAll(raw: string): Record<string, Prog> {
  try { return JSON.parse(raw || "{}") || {}; } catch { return {}; }
}

export function readAll(): Record<string, Prog> {
  try { return parseAll(localStorage.getItem(KEY) || ""); } catch { return {}; }
}

const EVT = "pd:prog";
const subscribe = (cb: () => void) => {
  addEventListener("storage", cb);
  addEventListener(EVT, cb);
  return () => { removeEventListener("storage", cb); removeEventListener(EVT, cb); };
};
/** Isi mentah penyimpanan progres, aman untuk SSR (server selalu string kosong). */
export const useProgRaw = () => useSyncExternalStore(subscribe, () => { try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; } }, () => "");
export const clearProg = () => { try { localStorage.removeItem(KEY); } catch {} dispatchEvent(new Event(EVT)); };

function writeAll(m: Record<string, Prog>) {
  const ids = Object.keys(m);
  if (ids.length > MAX) {
    ids.sort((a, b) => m[b].ts - m[a].ts);
    for (const id of ids.slice(MAX)) delete m[id];
  }
  try { localStorage.setItem(KEY, JSON.stringify(m)); } catch {}
  dispatchEvent(new Event(EVT));
}

export const getProg = (id: number): Prog | undefined => readAll()[id];
export const getDone = (id: number): number[] => getProg(id)?.done ?? [];

type Meta = Pick<Prog, "id" | "slug" | "type" | "title" | "poster" | "hue">;

export function saveProg(meta: Meta, ep: number, pos: number, dur: number) {
  const m = readAll();
  const old = m[meta.id];
  m[meta.id] = { ...meta, ep, pos: Math.floor(pos), dur: Math.floor(dur), ts: Date.now(), done: old?.done ?? [], finished: false };
  writeAll(m);
}

/** Tandai selesai. `next` = episode berikutnya yang sudah tayang (null bila tidak ada). */
export function markDone(meta: Meta, ep: number, next: number | null) {
  const m = readAll();
  const old = m[meta.id];
  const done = Array.from(new Set([...(old?.done ?? []), ep]));
  m[meta.id] = { ...meta, ep: next ?? ep, pos: 0, dur: 0, ts: Date.now(), done, finished: next === null };
  writeAll(m);
}

/** Posisi tersimpan untuk episode ini (detik), 0 bila tidak ada. */
export function localPos(id: number, ep: number): number {
  const p = getProg(id);
  return p && p.ep === ep && !p.finished ? p.pos : 0;
}
