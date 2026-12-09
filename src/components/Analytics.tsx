import Script from "next/script";
import { GA4_RE } from "@/lib/seo";

/** Google Analytics 4. Hanya di halaman publik (tidak di dashboard admin). ID divalidasi agar aman disisipkan.
    Tampilan halaman saat berpindah halaman di dalam situs dicatat oleh "Enhanced measurement" GA4 (riwayat browser). */
export function Analytics({ id }: { id: string }) {
  if (!GA4_RE.test(id)) return null;
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${id}`} strategy="afterInteractive" />
      <Script id="ga4" strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${id}');`}
      </Script>
    </>
  );
}
