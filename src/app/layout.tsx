import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./site.css";
import "./extra.css";
import { ClickFeedback } from "@/components/ClickFeedback";
import { PwaRegister } from "@/components/PwaRegister";
import { SITE_NAME, SITE_URL } from "@/lib/config";
import { getSeo } from "@/lib/seo";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-jakarta", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const seo = await getSeo();
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: seo["seo.home_title"], template: `%s | ${SITE_NAME}` },
    description: seo["seo.home_description"],
    icons: { icon: "/icon.svg", apple: "/apple-touch-icon.png" },
    appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: "black-translucent" },
    openGraph: { siteName: SITE_NAME, locale: "id_ID", type: "website" },
    // Kartu besar di semua halaman; gambar dari app/opengraph-image.tsx atau poster judul.
    twitter: { card: "summary_large_image" },
    verification: {
      ...(seo["seo.google_verification"] ? { google: seo["seo.google_verification"] } : {}),
      ...(seo["seo.bing_verification"] ? { other: { "msvalidate.01": seo["seo.bing_verification"] } } : {}),
    },
  };
}
export const viewport: Viewport = { themeColor: "#D6336C" };

const themeInit = `try{var t=localStorage.getItem('theme');if(!t)t=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme='dark'}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={jakarta.variable} data-theme="dark" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeInit }} /></head>
      <body>{children}<ClickFeedback /><PwaRegister /></body>
    </html>
  );
}
