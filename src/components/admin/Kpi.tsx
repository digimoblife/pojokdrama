import { fmtN } from "./Charts";

/* Kartu angka dengan perbandingan ke periode sebelumnya. min = batas data pembanding: di bawahnya
   persentase disembunyikan, karena lonjakan dari angka kecil menyesatkan. */
export function Kpi({ label, now, prev, min, fmt = fmtN, hint }: { label: string; now: number; prev: number; min: number; fmt?: (v: number) => string; hint?: string }) {
  const few = prev > 0 && prev < min;
  const d = prev >= min && prev > 0 ? ((now - prev) / prev) * 100 : null;
  return (
    <div className="card">
      <div className="l">{label}</div>
      <div className="v">{fmt(now)}</div>
      <div className={`d ${d !== null && d < 0 ? "dn" : "up"}`}>
        {d === null ? (few ? "Data pembanding masih sedikit" : (hint ?? (now ? "Belum ada data pembanding" : " "))) : `${d >= 0 ? "+" : ""}${d.toFixed(0)}% dari periode sebelumnya`}
      </div>
    </div>
  );
}
