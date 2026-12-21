import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/config";

/* Rayapan diarahkan ke halaman yang bisa diindeks. Log nginx Des 2026: sekitar 63% request crawler habis untuk
   URL duplikat, yaitu ?ep= (kanonik ke halaman serialnya) dan filter katalog (?genre=, ?tahun=, ... yang noindex).
   Halaman kanoniknya sudah ada di sitemap; pagination (?page=) tetap dibuka agar judul lama tetap ditemukan. */
const DISALLOW = [
  "/dashboard/", "/api/", "/masuk", "/offline", "/akun",
  // Form lapor masalah dan URL putar otomatis: tidak ada isi untuk diindeks (halaman judul sudah kanonik).
  "/bantuan/", "/*?*play=",
  // Episode tertentu: isi dan canonical sama dengan halaman serial.
  "/*?ep=", "/*&ep=",
  // Filter dan pencarian katalog (noindex). Hub yang bisa diindeks ada di /ongoing, /tamat, /genre, /tahun, /drama-korea/...
  "/*?*tipe=", "/*?*status=", "/*?*tahun=", "/*?*genre=", "/*?q=", "/*&q=",
];

/** Crawler pelatihan AI yang tidak membawa pengunjung. GPTBot sendiri mengirim ~186 ribu request dalam 2 minggu.
    Pencarian ChatGPT memakai OAI-SearchBot, yang tetap boleh lewat aturan "*". */
const BLOCKED = ["GPTBot", "CCBot", "Bytespider"];
/** Alat SEO: tetap boleh (data backlink dan audit), tetapi diperlambat. Google mengabaikan Crawl-delay. */
const SLOWED = ["SemrushBot", "AhrefsBot"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: DISALLOW },
      { userAgent: BLOCKED, disallow: "/" },
      // Grup khusus menggantikan grup "*" untuk bot itu, jadi daftar disallow diulang.
      { userAgent: SLOWED, allow: "/", disallow: DISALLOW, crawlDelay: 10 },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
