/* Teks SEO murni (tanpa database) agar bisa dipakai di mana saja dan diuji. */

/** Potong di batas kata, maksimal n karakter (deskripsi meta sekitar 155). */
export function clip(s: string, n = 155) {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n - 1);
  const sp = cut.lastIndexOf(" ");
  return `${cut.slice(0, sp > n / 2 ? sp : n - 1).replace(/[\s,;:\-–]+$/, "")}…`;
}

/** Sinopsis dari sumber impor kadang terpotong di tengah kalimat ("…yang dikenal sebagai").
    Dianggap terpotong bila tidak diakhiri tanda baca penutup. */
export function looksCut(s: string) {
  const t = s.trim();
  return !!t && !/[.!?…"”’')\]]$/.test(t);
}

/** Sinopsis untuk ditampilkan dan untuk schema: yang terpotong diberi elipsis supaya tidak terbaca putus. */
export function tidyOverview(s: string | null | undefined): string {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t && looksCut(t) ? `${t.replace(/[\s,;:\-–]+$/, "")}…` : t;
}

/** Deskripsi meta (sekitar 155 karakter) dari sinopsis, dengan kalimat cadangan bila sinopsis kosong,
    terlalu pendek, atau terpotong. Kalimat utuh diutamakan; potongan tidak pernah berakhir di tengah kata. */
export function metaDescription(overview: string | null | undefined, fallback: string, n = 155): string {
  const o = (overview ?? "").replace(/\s+/g, " ").trim();
  if (!o) return clip(fallback, n);
  if (!looksCut(o)) return o.length >= 70 ? clip(o, n) : withSentences(o, fallback, n);
  // Terpotong: pakai kalimat utuh terakhir bila cukup panjang.
  const m = /^(.*[.!?])\s/.exec(o);
  if (m && m[1].length >= 70) return clip(m[1], n);
  if (o.length >= n) return clip(o, n);
  return withSentences(tidyOverview(o), fallback, n);
}

/** Tambahkan kalimat dari `extra` satu per satu selama muat; kalimat yang tidak muat tidak dipotong. */
function withSentences(base: string, extra: string, n: number) {
  let out = base;
  for (const s of extra.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+/)) {
    if (`${out} ${s}`.length > n) break;
    out = `${out} ${s}`;
  }
  return out === base && base.length > n ? clip(base, n) : out;
}
