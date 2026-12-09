import { ImageResponse } from "next/og";
import { SITE_NAME } from "@/lib/config";

/* Gambar share bawaan (1200x630) untuk halaman tanpa poster sendiri: beranda, katalog, harga, info.
   Halaman judul memakai posternya sendiri (openGraph.images di title-meta.ts menimpa gambar ini). */
export const alt = `${SITE_NAME} - Nonton drama dan film Asia sub Indo`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const logo = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path fill="#D6336C" d="M18 2H46A16 16 0 0 1 62 18V46A16 16 0 0 1 46 62H20L2 44V18A16 16 0 0 1 18 2Z"/><g transform="translate(-3.5 1.5)"><path d="M23 50V14H37a11 11 0 0 1 0 22H23" fill="none" stroke="#fff" stroke-width="9" stroke-linejoin="round"/><path d="M30.5 20.7V29.3L38 25Z" fill="#fff" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></g></svg>')}`;

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 96px", background: "linear-gradient(135deg, #17121A 0%, #2A1420 100%)", color: "#fff" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
          <img src={logo} width={120} height={120} alt="" />
          <div style={{ display: "flex", fontSize: 84, fontWeight: 800, letterSpacing: -3 }}>
            <span>Pojok</span><span style={{ color: "#FF6B9A" }}>Drama</span>
          </div>
        </div>
        <div style={{ display: "flex", marginTop: 44, fontSize: 46, fontWeight: 700, lineHeight: 1.2, maxWidth: 980 }}>
          Nonton drama Korea, China, Jepang, Thailand, dan film sub Indo
        </div>
        <div style={{ display: "flex", marginTop: 22, fontSize: 30, color: "#C9B8C2" }}>
          Variety show · Running Man · Web drama · 480p &amp; 720p
        </div>
      </div>
    ),
    size,
  );
}
