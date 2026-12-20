"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Select } from "./Select";
import { CATEGORIES } from "@/db/schema";
import { catalogHref } from "@/lib/category-url";

export function CatalogFilter({ category, q, count }: { category?: string; q?: string; count: number }) {
  const router = useRouter();
  const sp = useSearchParams();
  const go = (c: string, query?: string) => {
    const keep = (k: string) => sp.get(k) || undefined;
    router.push(catalogHref({ kategori: c || undefined, q: query, tipe: keep("tipe"), status: keep("status"), tahun: keep("tahun"), genre: keep("genre") }));
  };
  return (
    <div className="ftool">
      <Select
        label="Kategori" value={category ?? ""}
        options={[{ value: "", label: "Semua kategori" }, ...CATEGORIES.map((c) => ({ value: c, label: c }))]}
        onChange={(v) => go(v, q)}
      />
      {category && <button className="btn gh" onClick={() => go("", q)}>Reset filter</button>}
      <span className="cnt" aria-live="polite">{count} judul</span>
    </div>
  );
}
