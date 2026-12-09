import type { Metadata } from "next";
import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/user-auth";
import { KINDS, MAX_BODY } from "@/lib/tickets";
import { createTicket } from "../actions";

export const metadata: Metadata = { title: "Laporkan masalah", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type SP = Promise<Record<string, string | undefined>>;

export default async function Lapor({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  // Tamu diarahkan masuk atau daftar dulu, lalu kembali ke form ini (dengan judul dan episode yang sama).
  const keep = new URLSearchParams();
  for (const k of ["judul", "ep", "q", "at"]) if (sp[k]) keep.set(k, sp[k]!);
  await requireUser(`/bantuan/lapor${keep.size ? `?${keep}` : ""}`);

  const titleId = parseInt(sp.judul ?? "", 10) || 0;
  const ep = parseInt(sp.ep ?? "", 10) || 0;
  const [t] = titleId
    ? await db.select({ title: schema.titles.title, type: schema.titles.type, slug: schema.titles.slug }).from(schema.titles)
      .where(and(eq(schema.titles.id, titleId), eq(schema.titles.status, "published"))).limit(1)
    : [];
  const kind = sp.kind && sp.kind in KINDS ? sp.kind : "playback";

  return (
    <div className="container" style={{ maxWidth: 640 }}>
      <div className="crumbs"><Link href="/">Beranda</Link> / Laporkan masalah</div>
      <h1 style={{ fontSize: 26, fontWeight: 800, letterSpacing: "-.02em" }}>Laporkan masalah video</h1>
      <p className="mu" style={{ margin: "6px 0 16px" }}>Ceritakan masalahnya. Admin akan memeriksa dan membalas di Profil → Tiket.</p>
      {sp.err && <div className="fnote err" role="alert">{sp.err}</div>}
      <form action={createTicket} className="card tkform" style={{ padding: 18 }}>
        {t && (
          <>
            <input type="hidden" name="titleId" value={titleId} />
            {ep > 0 && t.type === "series" && <input type="hidden" name="ep" value={ep} />}
            {sp.q && <input type="hidden" name="q" value={sp.q} />}
            {sp.at && <input type="hidden" name="at" value={sp.at} />}
            <div className="badge b-neu" style={{ justifySelf: "start" }}>{t.title}{t.type === "series" && ep > 0 ? ` · Episode ${ep}` : ""}</div>
          </>
        )}
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>Jenis masalah</legend>
          <div className="radios">
            {Object.entries(KINDS).map(([k, label]) => (
              <label key={k}><input type="radio" name="kind" value={k} defaultChecked={k === kind} />{label}</label>
            ))}
          </div>
        </fieldset>
        <label style={{ fontWeight: 700, fontSize: 14 }}>Pesan
          <textarea name="body" required minLength={5} maxLength={MAX_BODY} placeholder={t ? "Contoh: video berhenti di menit 12 dan tidak bisa dilanjutkan." : "Sebutkan judul dan episode yang bermasalah, lalu ceritakan masalahnya."} />
        </label>
        <span className="cnt">Maksimal {MAX_BODY} karakter. Info perangkat dikirim otomatis untuk membantu admin.</span>
        <div><button className="btn pri lg" type="submit">Kirim laporan</button></div>
      </form>
    </div>
  );
}
