"use client";

/** Cadangan terakhir: dipakai bila layout utama sendiri gagal. Harus memuat html dan body sendiri, tanpa CSS situs. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="id">
      <head><meta name="robots" content="noindex" /><title>Gangguan | PojokDrama</title></head>
      <body style={{ margin: 0, background: "#0F0A0D", color: "#F7EDF1", fontFamily: "system-ui,-apple-system,sans-serif", minHeight: "100vh", display: "grid", placeItems: "center", textAlign: "center", padding: 24 }}>
        <div style={{ maxWidth: 440 }}>
          <div style={{ width: 64, height: 64, borderRadius: 18, background: "#D6336C", margin: "0 auto 18px", display: "grid", placeItems: "center", fontSize: 34, fontWeight: 800, color: "#fff" }}>P</div>
          <h1 style={{ fontSize: 26, margin: "0 0 8px", letterSpacing: "-.02em" }}>Putarannya terhenti sebentar</h1>
          <p style={{ color: "#B49DA8", lineHeight: 1.6, margin: "0 0 20px" }}>Ada gangguan di pihak kami, bukan salahmu. Coba muat ulang beberapa saat lagi.</p>
          <button onClick={() => reset()} style={{ font: "inherit", fontWeight: 700, background: "#D6336C", color: "#fff", border: 0, borderRadius: 12, padding: "12px 22px", cursor: "pointer", marginRight: 8 }}>Coba lagi</button>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- muat ulang penuh: layout utama sedang rusak */}
          <a href="/" style={{ display: "inline-block", fontWeight: 700, color: "#F7EDF1", border: "1px solid #3A2A33", borderRadius: 12, padding: "12px 22px", textDecoration: "none" }}>Ke beranda</a>
          {error.digest && <p style={{ marginTop: 22, fontSize: 12, color: "#B49DA8" }}>Kode gangguan: <code>{error.digest}</code></p>}
        </div>
      </body>
    </html>
  );
}
