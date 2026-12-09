import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Sedang offline", robots: { index: false, follow: false } };

export default function OfflinePage() {
  return (
    <div style={{ textAlign: "center", padding: "80px 20px" }}>
      <h1 style={{ fontSize: 24, marginBottom: 12 }}>Kamu sedang offline</h1>
      <p style={{ opacity: 0.8, marginBottom: 20 }}>Sambungkan ke internet untuk lanjut menonton di PojokDrama.</p>
      <Link className="btn pri" href="/" style={{ display: "inline-block" }}>Coba lagi</Link>
    </div>
  );
}
