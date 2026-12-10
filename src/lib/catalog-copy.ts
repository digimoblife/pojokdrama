/* Teks SEO halaman katalog per kategori: title, H1, deskripsi meta, dan paragraf pengantar.
   Kata yang dipakai mengikuti kueri di docs/keyword-research.md ("nonton drakor sub indo", "drama korea terbaru"). */
import type { Category } from "@/db/schema";

type Copy = { title: string; h1: string; description: string; intro: string };

const ALIAS: Partial<Record<Category, string>> = { "Drama Korea": "drakor", "Drama China": "drachin" };

export function catalogCopy(cat: Category | undefined): Copy {
  if (!cat) return {
    title: "Katalog Drama dan Film Sub Indo",
    h1: "Katalog Drama dan Film Sub Indo",
    description: "Katalog lengkap drama Korea, drama China, film Asia, dan variety show sub indo di PojokDrama. Cari per kategori, genre, tahun, atau status tayang.",
    intro: "Semua drama, film, dan variety show sub indo di PojokDrama. Saring per kategori, genre, tahun, atau status tayang.",
  };
  const film = cat.startsWith("Film");
  const alias = ALIAS[cat];
  const lower = cat.replace(/^\S+/, (w) => w.toLowerCase()); // "drama Korea": nama negara tetap kapital
  if (cat === "Running Man") return {
    title: "Nonton Running Man Sub Indo Semua Episode",
    h1: "Nonton Running Man Sub Indo",
    description: "Nonton Running Man sub indo per episode di PojokDrama. Variety show Korea dengan Yoo Jae-suk dan kawan-kawan, diurutkan dari episode terbaru.",
    intro: "Kumpulan episode Running Man sub indo. Pilih episode untuk menonton atau membaca ringkasannya.",
  };
  if (cat === "Variety Show") return {
    title: "Nonton Variety Show Korea Sub Indo",
    h1: "Nonton Variety Show Korea Sub Indo",
    description: "Nonton variety show dan reality show Korea sub indo di PojokDrama, lengkap dengan daftar episode.",
    intro: "Variety show dan reality show Korea sub indo pilihan. Untuk Running Man, buka kategori Running Man.",
  };
  // Kata di bawah mengikuti keyword bervolume di docs/keyword-mapping.md bagian 0: "drama korea terbaru" (33,1K),
  // "streaming drama korea" (9,9K), "... subtitle indonesia", "film korea bahasa indonesia", "drama china bahasa indonesia".
  if (cat === "Drama Korea") return {
    title: "Drama Korea Terbaru Sub Indo: Nonton Drakor Online",
    h1: "Nonton Drama Korea Terbaru Sub Indo",
    description: "Nonton drama Korea terbaru subtitle Indonesia di PojokDrama. Streaming drakor ongoing dan tamat, lengkap dengan sinopsis, pemeran, dan daftar episode.",
    intro: "Daftar drama Korea (drakor) terbaru sub indo di PojokDrama, ongoing maupun tamat. Streaming dengan subtitle Indonesia, lalu saring per genre, tahun, atau status tayang.",
  };
  if (cat === "Drama China") return {
    title: "Nonton Drama China Sub Indo (Drachin) Terbaru",
    h1: "Nonton Drama China Sub Indo",
    description: "Nonton drama China (drachin) sub indo terbaru di PojokDrama: drama China kolosal, romantis, dan wuxia dengan subtitle bahasa Indonesia, ongoing maupun tamat.",
    intro: "Daftar drama China (drachin) sub indo di PojokDrama, dari drama China kolosal sampai romantis modern, semuanya dengan subtitle bahasa Indonesia. Saring per genre, tahun, atau status tayang.",
  };
  if (cat === "Film Korea") return {
    title: "Film Korea Sub Indo Terbaru (Bahasa Indonesia)",
    h1: "Nonton Film Korea Sub Indo",
    description: "Streaming film Korea sub indo terbaru dan klasik di PojokDrama, dengan subtitle bahasa Indonesia, lengkap dengan sinopsis, pemeran, dan durasi.",
    intro: "Daftar film Korea sub indo di PojokDrama, dari rilisan terbaru sampai judul lama yang masih dicari. Semua film dengan subtitle bahasa Indonesia.",
  };
  return {
    title: `Nonton ${cat} Sub Indo${alias ? ` (${alias[0].toUpperCase()}${alias.slice(1)})` : ""} Terbaru`,
    h1: `Nonton ${cat} Sub Indo`,
    description: film
      ? `Nonton ${lower} sub indo terbaru dan klasik di PojokDrama, lengkap dengan sinopsis, pemeran, dan durasi.`
      : `Nonton ${alias ?? lower} sub indo terbaru di PojokDrama: ${lower} ongoing dan tamat, lengkap dengan sinopsis, pemeran, dan daftar episode.`,
    intro: film
      ? `Daftar ${lower} sub indo di PojokDrama, dari rilisan terbaru sampai judul lama yang masih dicari.`
      : `Daftar ${lower}${alias ? ` (${alias})` : ""} sub indo di PojokDrama, ongoing maupun tamat. Saring per genre, tahun, atau status tayang.`,
  };
}
