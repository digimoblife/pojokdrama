/* Grafik SVG sederhana untuk dashboard admin (tanpa pustaka grafik). Dirender di server. */

export const fmtN = (n: number) => Math.round(n).toLocaleString("id-ID");
const axis = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1).replace(".", ",")} jt` : v >= 1e3 ? `${(v / 1e3).toFixed(v >= 1e4 ? 0 : 1).replace(".", ",")} rb` : String(Math.round(v)));
/** Batas atas sumbu yang "bulat" (kelipatan 1, 2, 2,5, 5 × 10^n) agar label sumbu tidak berulang. */
function niceTop(max: number, ticks: number): number {
  const raw = Math.max(max, 1) / ticks, p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((v) => v >= raw) ?? 10 * p;
  return Math.max(1, step) * ticks;
}
const dayLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });

export function LineChart({ days, series, height = 210 }: { days: string[]; series: { name: string; color: string; values: number[] }[]; height?: number }) {
  const W = 640, H = height, L = 40, B = 22, T = 8, R = 8, n = days.length;
  const max = niceTop(Math.max(0, ...series.flatMap((s) => s.values)), 4);
  const x = (i: number) => L + (n > 1 ? (i * (W - L - R)) / (n - 1) : (W - L - R) / 2);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const ticks = [0, Math.floor((n - 1) / 2), n - 1].filter((v, i, a) => a.indexOf(v) === i);
  return (
    <>
      <div className="lg2">{series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}</div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Grafik ${series.map((s) => s.name).join(" dan ")} per hari`}>
        {[0, 1, 2, 3, 4].map((k) => {
          const v = (max * k) / 4, yy = y(v);
          return <g key={k}><line x1={L} x2={W - R} y1={yy} y2={yy} stroke="var(--bd)" /><text x={L - 6} y={yy + 3} textAnchor="end">{axis(v)}</text></g>;
        })}
        {series.map((s) => {
          const d = s.values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
          return (
            <g key={s.name}>
              <path d={`${d}L${x(n - 1).toFixed(1)} ${y(0)}L${x(0).toFixed(1)} ${y(0)}Z`} style={{ fill: s.color, opacity: 0.1 }} />
              <path d={d} fill="none" style={{ stroke: s.color }} strokeWidth={2} strokeLinejoin="round" />
              {s.values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={n <= 31 ? 2.5 : 0} style={{ fill: s.color }}><title>{`${dayLabel(days[i])}: ${fmtN(v)} ${s.name.toLowerCase()}`}</title></circle>)}
            </g>
          );
        })}
        {ticks.map((i, k) => <text key={i} x={x(i)} y={H - 6} textAnchor={ticks.length === 1 ? "middle" : k === 0 ? "start" : k === ticks.length - 1 ? "end" : "middle"}>{dayLabel(days[i])}</text>)}
      </svg>
    </>
  );
}

export function VBars({ values, labels, fmt = fmtN, height = 170, label }: { values: number[]; labels: string[]; fmt?: (v: number) => string; height?: number; label: string }) {
  const W = 640, H = height, L = 44, B = 22, T = 8, n = values.length;
  const max = niceTop(Math.max(0, ...values), 3), bw = (W - L - 8) / n;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {[0, 1, 2, 3].map((k) => {
        const v = (max * k) / 3, yy = T + (H - T - B) * (1 - v / max);
        return <g key={k}><line x1={L} x2={W - 8} y1={yy} y2={yy} stroke="var(--bd)" /><text x={L - 6} y={yy + 3} textAnchor="end">{axis(v)}</text></g>;
      })}
      {values.map((v, i) => {
        const hh = ((H - T - B) * v) / max;
        return (
          <g key={i}>
            <rect x={L + i * bw + bw * 0.18} y={H - B - hh} width={bw * 0.64} height={hh} rx={3} style={{ fill: "var(--pr)" }}><title>{`${labels[i]}: ${fmt(v)}`}</title></rect>
            {(n <= 14 || i % 3 === 0) && <text x={L + i * bw + bw / 2} y={H - 6} textAnchor="middle">{labels[i]}</text>}
          </g>
        );
      })}
    </svg>
  );
}

export function Bars({ items, fmt = fmtN, empty = "Belum ada data." }: { items: [string, number][]; fmt?: (v: number) => string; empty?: string }) {
  if (!items.length) return <p className="mu2">{empty}</p>;
  const m = Math.max(1, ...items.map((i) => i[1]));
  return (
    <div className="bl">
      {items.map(([k, v]) => (
        <div className="r" key={k}><span>{k}</span><b>{fmt(v)}</b><div className="t"><i style={{ width: `${(v / m) * 100}%` }} /></div></div>
      ))}
    </div>
  );
}

export function Funnel({ steps }: { steps: [string, number][] }) {
  const top = Math.max(1, steps[0]?.[1] ?? 1);
  return (
    <div className="fn">
      {steps.map(([label, v], i) => {
        const prev = i ? steps[i - 1][1] : 0;
        return (
          <div className="s" key={label}>
            <span>{label}</span>
            <div className="bar" style={{ width: `${Math.max(3, Math.min(100, (v / top) * 100))}%` }}><i /></div>
            <span className="c">{fmtN(v)}<br /><small className="mu">{i === 0 ? "100%" : prev ? `${((v / prev) * 100).toFixed(1).replace(".", ",")}% dari atas` : "—"}</small></span>
          </div>
        );
      })}
    </div>
  );
}
