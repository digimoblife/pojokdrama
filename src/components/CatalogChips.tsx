import Link from "next/link";

export type Sel = { kategori?: string; q?: string; tipe?: string; status?: string; tahun?: string; genre?: string };

/** Chip filter cepat (tautan biasa, jadi tetap jalan tanpa JavaScript). Klik chip aktif untuk melepasnya. */
export function CatalogChips({ sel, years, genres }: { sel: Sel; years: number[]; genres: string[] }) {
  const href = (patch: Partial<Sel>) => {
    const p = new URLSearchParams();
    const next = { ...sel, ...patch };
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/katalog?${s}` : "/katalog";
  };
  const chip = (key: keyof Sel, value: string, label: string) => {
    const on = sel[key] === value;
    return <Link key={`${key}:${value}`} className={`fchip${on ? " on" : ""}`} href={href({ [key]: on ? undefined : value })} aria-pressed={on} scroll={false}>{label}</Link>;
  };
  return (
    <div className="fchips">
      <div className="fg"><span className="fl">Jenis</span><div className="fs">
        {chip("tipe", "series", "Serial")}{chip("tipe", "film", "Film")}
        {chip("status", "ongoing", "Ongoing")}{chip("status", "complete", "Tamat")}
      </div></div>
      {years.length > 0 && <div className="fg"><span className="fl">Tahun</span><div className="fs">{years.map((y) => chip("tahun", String(y), String(y)))}</div></div>}
      {genres.length > 0 && <div className="fg"><span className="fl">Genre</span><div className="fs">{genres.map((g) => chip("genre", g, g))}</div></div>}
    </div>
  );
}
