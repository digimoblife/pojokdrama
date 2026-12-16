import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Icon } from "@/components/Icon";
import { getSettings } from "@/lib/settings";
import { getUser } from "@/lib/user-auth";
import { BuyForm } from "@/components/BuyForm";
import { isNewBuyer } from "@/lib/orders";
import { priceFor, promoSummary } from "@/lib/pricing";
import { PromoCard } from "@/components/NewUserPromo";

export const metadata: Metadata = {
  title: "Harga Paket Premium",
  description: "Harga paket premium PojokDrama: nonton drama dan film sub indo tanpa batas kuota, kualitas 720p, bayar sekali tanpa langganan otomatis. Pilih paket harian sampai selamanya.",
  alternates: { canonical: "/harga" },
};
const rp = (n: number) => "Rp " + n.toLocaleString("id-ID");

export default async function Harga({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const { err } = await searchParams;
  const user = await getUser();
  const isLife = !!(user?.premium.active && user.premium.lifetime);
  // Tamu melihat harga pengguna baru sebagai ajakan; pengguna login mengikuti status sebenarnya.
  const newBuyer = user ? await isNewBuyer(user.id) : true;
  const FREE_EPISODES = (await getSettings())["quota.free_episodes_per_series"];
  const plans = await db.select().from(schema.plans).where(eq(schema.plans.isActive, true)).orderBy(asc(schema.plans.sort));
  const promo = newBuyer && !isLife ? promoSummary(plans) : null;
  const anyPromo = plans.some((p) => priceFor(p, newBuyer).kind === "new_user");
  return (
    <div className="container">
      <div className="ph">
        <span className="badge b-pre"><Icon name="crown" />Premium</span>
        <h1 style={{ marginTop: 12 }}>Pilih paket premium</h1>
        <p>Tanpa batas kuota, kualitas 720p, dan satu kali bayar tanpa langganan otomatis. Mau lanjut setelah habis? Cukup beli paket lagi, durasinya ditambahkan. Harga pengguna baru hanya berlaku untuk pembelian pertama; perpanjangan memakai harga normal. Pilih durasi yang cocok dengan jadwal nontonmu.</p>
      </div>
      {promo && <PromoCard promo={promo} />}
      {err && <p className="mu" role="alert" style={{ color: "var(--bad, #c0392b)", marginBottom: 12 }}>{err.slice(0, 200)}</p>}
      <div className="plans">
        {plans.map((p) => {
          const hot = p.tag === "Terlaris";
          const pr = priceFor(p, newBuyer), promo = pr.kind === "new_user";
          const per = p.durationDays === 1 ? "Cocok untuk mencoba" : p.durationDays ? `≈ ${rp(Math.round(pr.amount / p.durationDays))} per hari` : "Bayar sekali, tonton selamanya";
          return (
            <div key={p.id} className={`plan ${hot ? "hot" : ""}${p.isLifetime ? " life" : ""}`}>
              {p.tag && <span className={`tag badge ${hot ? "b-pk" : "b-pre"}`} style={hot ? { background: "var(--pr)", color: "var(--on)" } : undefined}>{p.tag}</span>}
              <h3>{p.name}</h3>{anyPromo && <div className="pd pold" aria-hidden={!promo}>{promo && <><s>{rp(pr.listPrice)}</s><span className="badge b-pre">Khusus pengguna baru</span></>}</div>}<div className="pr">{rp(pr.amount)}</div><div className="pd">{per}</div>
              <ul>
                <li><Icon name="check" />Tanpa batas kuota harian</li>
                <li><Icon name="check" />Kualitas 480p dan 720p</li>
                <li><Icon name="check" />Satu perangkat streaming sekaligus</li>
                {p.isLifetime && <li><Icon name="check" />Berlaku selama layanan beroperasi</li>}
              </ul>
              <BuyForm plan={p.code} className={`btn ${p.isLifetime ? "pre" : hot ? "pri" : "gh"}`} disabled={isLife} title={isLife ? "Akunmu sudah Premium Lifetime" : undefined}
                label={isLife ? "Sudah Lifetime" : user?.premium.active && !p.isLifetime ? "Perpanjang" : "Beli sekarang"} />
            </div>
          );
        })}
      </div>
      <div className="cmp"><table>
        <thead><tr><th></th><th>Tamu</th><th>Akun gratis</th><th>Premium</th></tr></thead>
        <tbody>
          <tr><td>Kuota per hari</td><td>1</td><td>3</td><td className="ok">Tanpa batas</td></tr>
          <tr><td>Episode per serial</td><td>{FREE_EPISODES}</td><td>{FREE_EPISODES}</td><td className="ok">Semua</td></tr>
          <tr><td>Kualitas</td><td>480p</td><td>480p</td><td className="ok">480p dan 720p</td></tr>
          <tr><td>Riwayat dan daftar tonton</td><td>-</td><td>Ya</td><td className="ok">Ya</td></tr>
          <tr><td>Biaya</td><td>Gratis</td><td>Gratis</td><td>{plans.length ? `Mulai ${rp(Math.min(...plans.map((p) => priceFor(p, newBuyer).amount)))}` : "-"}</td></tr>
        </tbody>
      </table></div>
    </div>
  );
}
