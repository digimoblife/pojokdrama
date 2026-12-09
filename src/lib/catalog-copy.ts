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
    title: "Nonton Variety Show Sub Indo",
    h1: "Nonton Variety Show Sub Indo",
    description: "Nonton variety show Korea dan Asia sub indo di PojokDrama, lengkap dengan daftar episode.",
    intro: "Variety show sub indo pilihan. Untuk Running Man, buka kategori Running Man.",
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
