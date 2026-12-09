"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Select } from "./Select";
import { CATEGORIES } from "@/db/schema";

export function CatalogFilter({ category, q, count }: { category?: string; q?: string; count: number }) {
  const router = useRouter();
  const sp = useSearchParams();
  const go = (c: string, query?: string) => {
    const p = new URLSearchParams();
    for (const k of ["tipe", "status", "tahun", "genre"]) { const v = sp.get(k); if (v) p.set(k, v); }
    if (c) p.set("kategori", c);
    if (query) p.set("q", query);
    const s = p.toString();
    router.push(s ? `/katalog?${s}` : "/katalog");
  };
  return (
    <div className="ftool">
      <Select
        label="Kategori" value={category ?? ""}
        options={[{ value: "", label: "Semua kategori" }, ...CATEGORIES.map((c) => ({ value: c, label: c }))]}
        onChange={(v) => go(v, q)}
      />
      {category && <button className="btn gh" onClick={() => go("", q)}>Reset filter</button>}
      <span className="cnt" aria-live="polite">{count} judul ditampilkan</span>
    </div>
  );
}
