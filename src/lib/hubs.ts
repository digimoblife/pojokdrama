/* Halaman hub yang bisa diindeks: /ongoing, /tamat, /genre/{slug}, /tahun/{tahun}.
   Kueri sasarannya dari docs/keyword-research.md: "drakor ongoing", "drama korea tamat", "drama korea romantis",
   "drakor 2026". Filter katalog (?genre=, ?tahun=) tetap noindex; hub ini versi yang bisa ditemukan di Google.
   Murni (tanpa database) agar bisa diuji. */

export type Genre = {
  slug: string;
  name: string;
  /** Tag di data impor yang masuk genre ini (dibandingkan tanpa beda huruf besar/kecil). */
  tags: string[];
  blurb: string;
  /** Title tag khusus bila pola umum tidak cocok (misalnya wuxia hanya ada di drama China). */
  title?: string;
};

export const GENRES: Genre[] = [
  { slug: "romantis", name: "Romantis", tags: ["Romance", "Romantic", "Romantic Comedy", "Romcom", "Rom-Com"], blurb: "Kisah cinta dari yang manis sampai yang bikin patah hati." },
  { slug: "komedi", name: "Komedi", tags: ["Comedy", "Romantic Comedy", "Romcom", "Rom-Com"], blurb: "Drama dan film lucu untuk hiburan ringan setelah hari yang panjang." },
  { slug: "thriller", name: "Thriller", tags: ["Thriller", "Psychological", "Suspense"], blurb: "Cerita penuh ketegangan, teka-teki, dan kejutan sampai episode terakhir." },
  { slug: "misteri", name: "Misteri", tags: ["Mystery"], blurb: "Kasus dan rahasia yang terungkap pelan-pelan." },
  { slug: "aksi", name: "Aksi", tags: ["Action", "Adventure"], blurb: "Laga, perkelahian, dan kejar-kejaran yang memacu adrenalin." },
  { slug: "fantasi", name: "Fantasi", tags: ["Fantasy", "Sci-Fi", "Supernatural"], blurb: "Dunia gaib, perjalanan waktu, dan tokoh dengan kekuatan luar biasa." },
  { slug: "melodrama", name: "Melodrama", tags: ["Melodrama"], blurb: "Kisah emosional tentang cinta, kehilangan, dan pengorbanan." },
  { slug: "sejarah", name: "Sejarah", tags: ["Historical", "War", "Period"], blurb: "Drama kolosal dan kisah kerajaan masa lalu, termasuk sageuk Korea dan drama kostum China." },
  { slug: "horor", name: "Horor", tags: ["Horror"], blurb: "Hantu, kutukan, dan teror yang bikin merinding." },
  { slug: "kriminal", name: "Kriminal", tags: ["Crime", "Law", "Detective"], blurb: "Detektif, jaksa, pengacara, dan dunia kejahatan." },
  { slug: "keluarga", name: "Keluarga", tags: ["Family"], blurb: "Kisah hangat tentang keluarga dan hubungan antargenerasi." },
  { slug: "remaja", name: "Remaja", tags: ["Youth", "School"], blurb: "Kisah anak sekolah, persahabatan, dan masa muda." },
  { slug: "medis", name: "Medis", tags: ["Medical"], blurb: "Kisah dokter, perawat, dan kehidupan di rumah sakit." },
  { slug: "wuxia", name: "Wuxia", tags: ["Wuxia"], blurb: "Drama China tentang dunia persilatan, pendekar, dan sekte bela diri.", title: "Nonton Drama China Wuxia Sub Indo" },
];

/** Genre dengan judul sebanyak ini atau lebih yang masuk sitemap dan diindeks. Di bawahnya: noindex (halaman tipis). */
export const HUB_MIN = 6;

export const genreBySlug = (slug: string) => GENRES.find((g) => g.slug === slug);

/** Genre-genre yang dicakup sebuah tag ("mystery" dan "Mystery" sama-sama Misteri). */
export function genresOfTags(tags: string[]): Genre[] {
  const low = new Set(tags.map((t) => t.trim().toLowerCase()));
  return GENRES.filter((g) => g.tags.some((t) => low.has(t.toLowerCase())));
}

/** Tahun yang punya halaman /tahun/{tahun}. Rentang tetap agar tahun di luar rentang 404 sungguhan. */
export function hubYears(now = new Date()): number[] {
  const last = now.getFullYear() + 1;
  return Array.from({ length: last - 1990 + 1 }, (_, i) => last - i);
}

export type Breakdown = { category: string; n: number }[];

const LOWER_CAT: Record<string, string> = {
  "Drama Korea": "drama Korea", "Drama China": "drama China", "Drama Jepang": "drama Jepang", "Drama Thailand": "drama Thailand",
  "Film Korea": "film Korea", "Film China": "film China", "Film Jepang": "film Jepang", "Film Thailand": "film Thailand",
  "Variety Show": "variety show", "Running Man": "episode Running Man", "18+": "konten 18+", "Lainnya": "judul lain",
};

/** "120 drama Korea, 40 drama China, dan 12 film Thailand". Lebih dari 4 kategori: sisanya "N judul lainnya". */
export function breakdownText(b: Breakdown, max = 4): string {
  const sorted = b.filter((x) => x.n > 0).sort((a, z) => z.n - a.n);
  const parts = sorted.slice(0, max).map((x) => `${x.n} ${LOWER_CAT[x.category] ?? x.category}`);
  const rest = sorted.slice(max).reduce((s, x) => s + x.n, 0);
  if (rest) parts.push(`${rest} judul lainnya`);
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")}${parts.length > 2 ? "," : ""} dan ${parts[parts.length - 1]}`;
}

export type HubCopy = { title: string; h1: string; description: string; intro: string };

export function genreCopy(g: Genre, total: number, b: Breakdown): HubCopy {
  const low = g.name.toLowerCase();
  const isi = total ? ` Ada ${total} judul ${low} sub indo: ${breakdownText(b)}.` : "";
  return {
    // Genre yang punya hub /drama-korea/{slug} tidak memakai "drama korea {genre}" di title, supaya tidak bersaing.
    title: g.title ?? (hasKoreaHub(g.slug) ? `Drama ${g.name} Sub Indo: Korea, China, dan Film` : `Drama Korea ${g.name} dan Drama China ${g.name} Sub Indo`),
    h1: `Drama dan Film ${g.name} Sub Indo`,
    description: `Nonton drama Korea ${low}, drama China ${low}, dan film ${low} sub indo di PojokDrama. ${g.blurb}`,
    intro: `${g.blurb}${isi}`,
  };
}

/** Hub genre per negara: /drama-korea/{slug}, /drama-china/{slug}. Keyword seperti "drama korea romantis" (6,6K)
    dan "drama china kolosal" (2,9K) mendapat halaman sendiri, terpisah dari /genre/{slug} yang lintas negara
    (docs/keyword-mapping.md bagian 0 dan 2.1). Tambah entri di sini untuk membuka hub baru. */
export type CountryHub = {
  base: "drama-korea" | "drama-china"; category: "Drama Korea" | "Drama China"; country: string; alias: string;
  slug: string; name: string; tags: string[]; blurb: string;
  /** Genre lintas negara (/genre/{slug}) yang ditautkan sebagai "lainnya". */
  genre: string;
  /** Syarat tambahan: judul juga harus punya salah satu tag ini (genre gabungan seperti komedi romantis). */
  alsoTags?: string[];
};

const fromGenre = (slug: string) => {
  const g = genreBySlug(slug)!;
  return { slug: g.slug, name: g.name, tags: g.tags, blurb: g.blurb, genre: g.slug };
};
const KOREA = { base: "drama-korea", category: "Drama Korea", country: "Korea", alias: "drakor" } as const;
const CHINA = { base: "drama-china", category: "Drama China", country: "China", alias: "drachin" } as const;

export const COUNTRY_HUBS: CountryHub[] = [
  { ...KOREA, ...fromGenre("romantis") },
  // Kolosal = drama kostum berlatar masa lalu: sejarah, perang, wuxia, xianxia.
  { ...CHINA, slug: "kolosal", name: "Kolosal", genre: "sejarah",
    tags: [...genreBySlug("sejarah")!.tags, "Wuxia", "Xianxia", "Costume", "Ancient", "Martial Arts", "Kolosal"],
    blurb: "Drama China berlatar masa lalu: intrik istana, perang antarkerajaan, pendekar wuxia, dan dunia dewa xianxia dengan kostum megah." },
  // Komedi romantis = bertag romantis dan komedi. Tag gabungan ("Romantic Comedy", "Romcom") ada di genre romantis
  // dan komedi, jadi satu tag itu saja sudah cukup. Keyword: "drama korea comedy romance" (2,4K), "drama korea komedi romantis".
  { ...KOREA, slug: "komedi-romantis", name: "Komedi Romantis", genre: "komedi",
    tags: genreBySlug("romantis")!.tags, alsoTags: genreBySlug("komedi")!.tags,
    blurb: "Romcom Korea (comedy romance): kisah cinta yang lucu, manis, dan bikin senyum sendiri, dari kontrak pernikahan sampai cinta di kantor." },
];

export const countryHubKey = (h: Pick<CountryHub, "base" | "slug">) => `${h.base}/${h.slug}`;
export const countryHubHref = (h: Pick<CountryHub, "base" | "slug">) => `/${countryHubKey(h)}`;
export const countryHub = (base: string, slug: string) => COUNTRY_HUBS.find((h) => h.base === base && h.slug === slug);
/** Apakah judul (kategori dan tag) masuk sebuah hub negara. Sama dengan filter di listTitles. */
export function countryHubMatches(h: CountryHub, category: string, tags: string[]): boolean {
  if (category !== h.category) return false;
  const low = new Set(tags.map((t) => t.toLowerCase()));
  const any = (list: string[]) => list.some((t) => low.has(t.toLowerCase()));
  return any(h.tags) && (!h.alsoTags || any(h.alsoTags));
}

/** Genre lintas negara yang namanya sama dengan hub Korea melepas "drama korea {genre}" dari title-nya. */
const hasKoreaHub = (slug: string) => COUNTRY_HUBS.some((h) => h.base === "drama-korea" && h.slug === slug);

/** Teks hub per negara. "terbaru" mengikuti sugesti "drama korea {genre} terbaru" di riset. */
export function countryHubCopy(h: CountryHub, total: number): HubCopy {
  const low = h.name.toLowerCase();
  const other = genreBySlug(h.genre)!;
  const isi = total ? ` Ada ${total} ${h.alias} ${low} sub indo, diurutkan dari yang terbaru.` : "";
  const desc = (count: boolean) => `Nonton drama ${h.country} ${low} terbaru sub indo di PojokDrama${count ? `: ${total} ${h.alias} ${low}` : ""}, ongoing dan tamat, streaming dengan subtitle Indonesia dan sinopsis lengkap.`;
  // Jumlah judul dilepas bila deskripsi lewat 160 karakter (nama genre panjang).
  const description = total && desc(true).length <= 160 ? desc(true) : desc(false);
  return {
    title: `Drama ${h.country} ${h.name} Terbaru Sub Indo`,
    h1: `Drama ${h.country} ${h.name} Sub Indo`,
    description,
    intro: `${h.blurb}${isi} Judul dari negara lain ada di halaman Drama dan Film ${other.name}.`,
  };
}

export function yearCopy(y: number, total: number, b: Breakdown): HubCopy {
  return {
    title: `Drakor ${y} dan Drama ${y} Sub Indo`,
    h1: `Drama dan Film ${y} Sub Indo`,
    description: `Nonton drama Korea, drama China, dan film rilis ${y} sub indo di PojokDrama${total ? `: ${total} judul tahun ${y}` : ""}.`,
    intro: total ? `Judul rilis tahun ${y} di PojokDrama: ${breakdownText(b)}. Diurutkan dari yang terakhir ditambahkan.` : `Belum ada judul rilis tahun ${y} di PojokDrama.`,
  };
}

export function stateCopy(state: "ongoing" | "complete", total: number, b: Breakdown): HubCopy {
  if (state === "ongoing") return {
    title: "Drakor Ongoing Sub Indo: Drama yang Sedang Tayang",
    h1: "Drama Ongoing Sub Indo",
    description: "Nonton drakor ongoing dan drama China yang sedang tayang, sub indo, di PojokDrama. Episode baru ditambahkan setelah tayang.",
    intro: total ? `Drama yang masih tayang: ${breakdownText(b)}. Buka judulnya untuk melihat episode yang sudah tersedia.` : "Belum ada drama ongoing saat ini. Lihat drama yang sudah tamat untuk ditonton maraton.",
  };
  return {
    title: "Drama Tamat Sub Indo: Drakor dan Drama China Tamat",
    h1: "Drama Tamat Sub Indo",
    description: `Nonton drama Korea dan drama China yang sudah tamat tayang, sub indo, di PojokDrama. Cocok untuk maraton dari episode pertama sampai akhir.`,
    intro: total ? `Drama yang sudah tamat tayang: ${breakdownText(b)}. Cocok untuk maraton tanpa menunggu episode baru.` : "Belum ada drama tamat.",
  };
}

/** Nomor halaman dari ?page=. Nilai tidak valid dianggap halaman 1. */
export const pageOf = (v?: string) => (/^\d{1,4}$/.test(v ?? "") ? Math.max(1, Number(v)) : 1);
export const pagedHref = (base: string, page: number) => (page > 1 ? `${base}?page=${page}` : base);

type Counts = { genres: Record<string, number>; years: Record<number, number>; ongoing: number; complete: number;
  /** Jumlah judul per hub negara, kunci "drama-korea/romantis". */
  countryHubs?: Record<string, number> };
type Link = { href: string; label: string };

/** Tautan ke hub lain yang cukup isinya (hub tipis tidak ditautkan). */
export function hubLinks(c: Counts, skip?: string): { label: string; links: Link[] }[] {
  const ok = (href: string) => href !== skip;
  return [
    { label: "Status tayang", links: [
      ...(c.ongoing ? [{ href: "/ongoing", label: `Ongoing (${c.ongoing})` }] : []),
      ...(c.complete ? [{ href: "/tamat", label: `Tamat (${c.complete})` }] : []),
    ].filter((l) => ok(l.href)) },
    { label: "Genre", links: GENRES.filter((g) => (c.genres[g.slug] ?? 0) >= HUB_MIN)
      .sort((a, b) => (c.genres[b.slug] ?? 0) - (c.genres[a.slug] ?? 0))
      .map((g) => ({ href: `/genre/${g.slug}`, label: g.name })).filter((l) => ok(l.href)) },
    { label: "Tahun rilis", links: Object.entries(c.years).filter(([, n]) => n >= HUB_MIN).map(([y]) => Number(y)).sort((a, b) => b - a).slice(0, 10)
      .map((y) => ({ href: `/tahun/${y}`, label: String(y) })).filter((l) => ok(l.href)) },
    { label: "Drama per negara dan genre", links: COUNTRY_HUBS.filter((h) => (c.countryHubs?.[countryHubKey(h)] ?? 0) >= HUB_MIN)
      .map((h) => ({ href: countryHubHref(h), label: `Drama ${h.country} ${h.name}` })).filter((l) => ok(l.href)) },
  ];
}
