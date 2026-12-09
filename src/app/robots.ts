import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/config";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{
      userAgent: "*",
      allow: "/",
      disallow: [
        "/dashboard/", "/api/", "/masuk", "/offline", "/akun",
        // Form lapor masalah dan URL putar otomatis: tidak ada isi untuk diindeks (halaman judul sudah kanonik).
        "/bantuan/", "/*?*play=",
      ],
    }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
