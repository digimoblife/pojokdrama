/* Paragraf "Tentang" dan tabel info di halaman judul, disusun dari data katalog (audit SEO: halaman judul
   hanya ~140 kata). Hanya fakta yang ada di database; bagian tanpa data dilewati, tidak ada teks pengisi. */

export type AboutInput = {
  title: string;
  year: number;
  type: "film" | "series";
  category: string;
  country: string | null;
  tags: string[];
  director: string | null;
  cast: string[];
  releaseDate: string | null;
  runtimeMinutes: number | null;
  seriesState: "ongoing" | "complete" | null;
  totalEpisodes: number | null;
  released: number;
  freeEpisodes: number;
  siteName: string;
};

/** "Drama Korea" → "drama Korea", "Variety Show" → "variety show", "Lainnya" → "serial"/"film". */
export function kindLabel(category: string, type: "film" | "series") {
  if (category === "Lainnya") return type === "film" ? "film" : "serial";
  if (category === "Variety Show") return category.toLowerCase();
  if (category === "18+") return "tontonan 18+";
  if (category === "Running Man") return "variety show Running Man";
  return category.replace(/^\S+/, (w) => w.toLowerCase());
}

/** "a", "a dan b", "a, b, dan c" */
export function joinId(xs: string[]) {
  if (xs.length <= 1) return xs[0] ?? "";
  return `${xs.slice(0, -1).join(", ")}${xs.length > 2 ? "," : ""} dan ${xs[xs.length - 1]}`;
}

const tanggal = (d: string) =>
  new Date(`${d}T00:00:00+07:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });

/** Genre dengan huruf pertama kapital ("crime" → "Crime"); sisanya dibiarkan agar singkatan seperti "BL" tetap.
    Tag tahun dan duplikat dibuang. */
export const genreList = (tags: string[]) =>
  Array.from(new Set(tags.filter((g) => !/^\d{4}$/.test(g.trim())).map((g) => g.trim().replace(/^\p{Ll}/u, (c) => c.toUpperCase())).filter(Boolean)));

/** Nama pemeran tanpa keterangan pembeda dari sumber data, misalnya "Kim Mi-Kyung (1963)". */
export const personName = (s: string) => s.replace(/\s*\((?:\d{4}|[^)]{0,20}\d{4}[^)]{0,10})\)\s*$/, "").trim();

export function aboutParagraphs(t: AboutInput): string[] {
  const kind = kindLabel(t.category, t.type);
  const unit = t.type === "film" ? "Film" : "Serial";
  const out: string[] = [];

  const s1 = [`${t.title} adalah ${kind} yang dirilis ${t.releaseDate ? `pada ${tanggal(t.releaseDate)}` : `tahun ${t.year}`}.`];
  const genres = genreList(t.tags).map((g) => g.toLowerCase());
  if (genres.length) s1.push(`${unit} ini bergenre ${joinId(genres.slice(0, 4))}.`);
  const directors = (t.director ?? "").split(",").map((x) => personName(x)).filter(Boolean);
  const cast = t.cast.map(personName).filter(Boolean);
  if (directors.length && cast.length) s1.push(`Disutradarai oleh ${joinId(directors)}, ${t.title} dibintangi ${joinId(cast.slice(0, 4))}.`);
  else if (directors.length) s1.push(`${unit} ini disutradarai oleh ${joinId(directors)}.`);
  else if (cast.length) s1.push(`${unit} ini dibintangi ${joinId(cast.slice(0, 4))}.`);
  out.push(s1.join(" "));

  const s2: string[] = [];
  if (t.type === "series") {
    const total = t.totalEpisodes ?? t.released;
    if (t.seriesState === "ongoing") s2.push(`${t.title} masih tayang: ${t.released} dari ${total} episode sudah tersedia.`);
    else if (total) s2.push(`${t.title} terdiri dari ${total} episode dan sudah tamat, jadi bisa ditonton sampai selesai.`);
    if (t.released) s2.push(`Episode 1 sampai ${Math.min(t.freeEpisodes, t.released)} bisa ditonton gratis${t.released > t.freeEpisodes ? ", episode berikutnya khusus anggota premium" : ""}.`);
  } else if (t.runtimeMinutes) {
    s2.push(`Durasi film sekitar ${t.runtimeMinutes} menit.`);
  }
  s2.push(`Semua tayangan di ${t.siteName} memakai subtitle Indonesia dan bisa diputar di HP maupun komputer dalam kualitas 480p atau 720p.`);
  out.push(s2.join(" "));
  return out;
}

/** Baris tabel info (label, nilai). */
export function infoRows(t: AboutInput): [string, string][] {
  const rows: [string, string][] = [["Judul", t.title], ["Kategori", t.category], ["Tahun", String(t.year)]];
  if (t.releaseDate) rows.push(["Tanggal rilis", tanggal(t.releaseDate)]);
  if (t.country) rows.push(["Negara", t.country]);
  const genres = genreList(t.tags);
  if (genres.length) rows.push(["Genre", genres.join(", ")]);
  const directors = (t.director ?? "").split(",").map(personName).filter(Boolean);
  if (directors.length) rows.push(["Sutradara", directors.join(", ")]);
  const cast = t.cast.map(personName).filter(Boolean);
  if (cast.length) rows.push(["Pemeran", cast.join(", ")]);
  if (t.type === "series") {
    rows.push(["Episode", String(t.totalEpisodes ?? t.released)]);
    if (t.seriesState) rows.push(["Status", t.seriesState === "ongoing" ? `Ongoing (${t.released} episode tersedia)` : "Tamat"]);
  } else if (t.runtimeMinutes) rows.push(["Durasi", `${t.runtimeMinutes} menit`]);
  rows.push(["Subtitle", "Indonesia"]);
  return rows;
}
