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
  const t = cleanSynopsis(s);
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

/** Buang teks promosi yang ikut tersalin dari situs sumber di awal sinopsis, misalnya
    "Link Nonton Drama Korea X Full Episode Subtitle Indonesia." atau "Nonton Variety Show X Sub Indo, ...",
    dan pulihkan kutip pembuka yang hilang ('Destined" disutradarai ...' → '"Destined" disutradarai ...'). */
export function cleanSynopsis(s: string | null | undefined): string {
  let t = (s ?? "").replace(/\s+/g, " ").trim();
  const orig = t;
  for (let i = 0; i < 2; i++) {
    const next = t.replace(/^(?:link\s+)?(?:nonton|download|streaming)\b[^.!?]{0,160}?\b(?:sub(?:title)?\s+indo(?:nesia)?|full\s+episode)\b[^.!?,]{0,60}?[.!?,]\s*/i, "").trim();
    if (next === t || next.length < 20) break;
    t = next;
  }
  if (t !== orig) t = t.replace(/^[a-z]/, (c) => c.toUpperCase());
  const quotes = (t.match(/"/g) ?? []).length;
  if (quotes % 2 === 1 && /^[^"\s][^"]{0,80}"/.test(t)) t = `"${t}`;
  return t;
}

export type DescTitle = {
  title: string; year: number; category: string; type: "film" | "series";
  seriesState?: "ongoing" | "complete" | null; totalEpisodes?: number | null; episodeCount?: number; runtimeMinutes?: number | null;
};

// Kategori yang namanya sudah ada di judul atau terlalu umum tidak disebut ("Running Man Episode 348").
const NO_LABEL = new Set(["Running Man", "Lainnya"]);

/** Label kategori di title tag. "Drakor" mengikuti kueri terbanyak di riset keyword ("nonton drakor {judul}"). */
export function categoryLabel(category: string): string {
  if (NO_LABEL.has(category)) return "";
  return category === "Drama Korea" ? "Drakor" : category;
}

/** Kalimat pembuka deskripsi: keyword utama dan fakta singkat (jumlah episode, status, durasi). */
export function descLead(t: DescTitle): string {
  const cat = NO_LABEL.has(t.category) ? "" : `${t.category} `;
  const facts: string[] = [];
  if (t.type === "series" && t.category !== "Running Man") {
    const n = t.totalEpisodes ?? t.episodeCount;
    if (n) facts.push(`${n} episode`);
    if (t.seriesState === "complete") facts.push("tamat");
    else if (t.seriesState === "ongoing") facts.push("ongoing");
  } else if (t.runtimeMinutes) facts.push(`${t.runtimeMinutes} menit`);
  return `Nonton ${cat}${t.title} (${t.year}) sub indo${facts.length ? `, ${facts.join(", ")}` : ""}.`;
}

const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Sinopsis sumber sering diawali "Drama Korea {Judul} (2016) Berkisah tentang …". Setelah kalimat pembuka yang
    sudah menyebut kategori dan tahun, cukup "{Judul} berkisah tentang …". */
export function synopsisFor(t: DescTitle, o: string): string {
  const m = new RegExp(`^(?:${esc(t.category)}\\s+)?(${esc(t.title)})(?:\\s*\\(${t.year}\\))?\\s+(\\p{Lu})(\\p{Ll}+)\\b`, "iu").exec(o);
  if (!m) return o;
  const verb = /^(?:berkisah|bercerita|menceritakan|mengisahkan|adalah|merupakan|mengikuti)$/i.test(m[2] + m[3]);
  return `${t.title} ${verb ? m[2].toLowerCase() : m[2]}${m[3]}${o.slice(m[0].length)}`;
}

/** Deskripsi meta halaman judul: kalimat pembuka berisi keyword, lalu sinopsis bersih sebanyak yang muat.
    Kalimat sinopsis ditambahkan utuh; hanya bila kalimat pertama tidak muat ia dipotong di batas kata. */
export function titleDescription(t: DescTitle, overview: string | null | undefined, fallback: string, n = 160): string {
  const lead = descLead(t);
  const o = synopsisFor(t, cleanSynopsis(overview));
  const body = o ? (looksCut(o) ? (/^(.*[.!?])\s/.exec(o)?.[1] ?? tidyOverview(o)) : o) : "";
  const extra = body || fallback.split(/(?<=[.!?])\s+/).slice(1).join(" ");
  let out = lead;
  for (const s of extra.split(/(?<=[.!?…])\s+/)) {
    if (`${out} ${s}`.length <= n) { out = `${out} ${s}`; continue; }
    if (out === lead && n - lead.length >= 60) out = clip(`${out} ${s}`, n);
    break;
  }
  return out;
}

/** Title tag halaman judul. {label} diisi label kategori; bila title jadi terlalu panjang, label dilepas. */
export function titleTag(pattern: string, fill: (p: string, label: string) => string, label: string, max = 62, suffix = " | PojokDrama"): string {
  const withLabel = fill(pattern, label);
  if (!label || (withLabel + suffix).length <= max) return withLabel;
  return fill(pattern, "");
}
