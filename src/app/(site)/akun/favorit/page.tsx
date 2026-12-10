import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Icon } from "@/components/Icon";
import { Poster } from "@/components/Poster";
import { requireUser } from "@/lib/user-auth";
import { ageOk } from "@/lib/age";
import { cardsByIds } from "@/lib/titles";
import { removeFavorite } from "../actions";

export default async function Favorit() {
  const u = await requireUser("/akun/favorit");
  const f = schema.favorites;
  const rows = await db.select().from(f).where(eq(f.userId, u.id)).orderBy(desc(f.createdAt)).limit(200);
  const cards = await cardsByIds(rows.map((r) => r.titleId), await ageOk());
  if (!cards.length) return (
    <div className="ph" style={{ marginTop: 10 }}><h2 style={{ fontSize: 20, fontWeight: 800 }}>Belum ada favorit</h2>
      <p>Tekan Tambah ke Favorit di halaman judul untuk menyimpannya di sini.</p>
      <div style={{ marginTop: 16 }}><Link className="btn pri lg" href="/katalog">Jelajahi katalog</Link></div></div>
  );
  return (
    <>
      <div className="sechead"><h2>Favorit ({cards.length})</h2></div>
      <div className="grid">
        {cards.map((t) => (
          <div className="wrapc" key={t.id}>
            <form action={removeFavorite}><input type="hidden" name="titleId" value={t.id} />
              <button className="rm" type="submit" aria-label={`Hapus ${t.title} dari favorit`}><Icon name="x" /></button></form>
            <Poster t={t} />
          </div>
        ))}
      </div>
    </>
  );
}
