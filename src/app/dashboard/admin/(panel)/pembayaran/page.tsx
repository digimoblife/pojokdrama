import { requireAdmin } from "@/lib/admin-auth";
import { SITE_URL } from "@/lib/config";
import { apiKeyPrefix, getPaymentMode, loadCreds, mask, MODES, problemOf, WEBHOOK_PREFIX, type Mode } from "@/lib/payment-config";
import { POKETO_MIN_AMOUNT } from "@/lib/poketo";
import { savePaymentKeys, savePaymentMode, testPaymentKey } from "../../actions";
import { Flash, first, type SP } from "@/components/admin/Flash";

const INFO: Record<Mode, { name: string; desc: string }> = {
  sandbox: { name: "Sandbox", desc: "Uji coba. Tidak ada uang asli; pembayaran disimulasikan di halaman bayar Poketo." },
  production: { name: "Production", desc: "Pembayaran asli lewat QRIS, Virtual Account, dan kartu debit." },
};

export default async function Payment({ searchParams }: { searchParams: SP }) {
  await requireAdmin();
  const sp = await searchParams;
  const [mode, creds] = await Promise.all([getPaymentMode(), loadCreds()]);
  const webhook = `${SITE_URL}/api/webhooks/payment/poketo`;
  return (
    <>
      <div className="pgh"><div><h1>Pembayaran</h1><p>Poketo, pembelian sekali bayar tanpa langganan otomatis. Isi kunci tiap mode, tes koneksinya, lalu pilih mode yang aktif.</p></div></div>
      <Flash ok={first(sp.ok)} err={first(sp.err)} />

      <div className="card" style={{ marginBottom: 18 }}>
        <h2>Mode aktif: {INFO[mode].name}</h2>
        <p className="mu" style={{ margin: "6px 0 14px" }}>
          {mode === "production" ? "Pembeli membayar dengan uang asli." : "Mode uji: pembeli tidak ditagih, dan pembayaran simulasi tidak memberi premium bila mode Production aktif."}
        </p>
        <div className="fgrid">
          {MODES.map((m) => {
            const c = creds[m], on = mode === m, problem = problemOf(m, creds);
            return (
              <form key={m} action={savePaymentMode} className="card" style={{ margin: 0, borderColor: on ? "var(--pr)" : undefined }} autoComplete="off">
                <input type="hidden" name="mode" value={m} />
                <h3>{INFO[m].name}{on && " (aktif)"}</h3>
                <p className="mu" style={{ margin: "4px 0 12px" }}>{INFO[m].desc}</p>

                <label className="fr">Kunci API
                  <input className="fi" name="apiKey" type="password" autoComplete="new-password" spellCheck={false}
                    placeholder={c.apiKey ? `${mask(c.apiKey)} (kosongkan untuk mempertahankan)` : `${apiKeyPrefix(m)}...`} />
                  <small>{c.apiKey ? `Tersimpan${c.source.apiKey === "env" ? " dari .env" : ""}.` : "Belum diisi."} Dari Poketo: Merchant, Pengaturan API.</small>
                </label>
                <label className="fr">Signing secret webhook
                  <input className="fi" name="webhookSecret" type="password" autoComplete="new-password" spellCheck={false}
                    placeholder={c.webhookSecret ? `${mask(c.webhookSecret)} (kosongkan untuk mempertahankan)` : `${WEBHOOK_PREFIX}...`} />
                  <small>{c.webhookSecret ? `Tersimpan${c.source.webhookSecret === "env" ? " dari .env" : ""}.` : "Belum diisi."} Muncul setelah URL webhook disimpan di Poketo.</small>
                </label>
                {c.source.apiKey === "db" && <label style={{ display: "flex", gap: 8, fontSize: 13, margin: "4px 0" }}><input type="checkbox" name="clearApiKey" value="1" />Hapus kunci API tersimpan</label>}
                {c.source.webhookSecret === "db" && <label style={{ display: "flex", gap: 8, fontSize: 13, margin: "4px 0" }}><input type="checkbox" name="clearSecret" value="1" />Hapus signing secret tersimpan</label>}

                {m === "production" && !on && (
                  <label style={{ display: "flex", gap: 8, fontSize: 13, margin: "10px 0 0" }}>
                    <input type="checkbox" name="confirm" value="1" />Saya paham Production memproses uang asli.
                  </label>
                )}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
                  <button className="btn gh" type="submit" formAction={savePaymentKeys}>Simpan kunci</button>
                  <button className="btn gh" type="submit" formAction={testPaymentKey} disabled={!!problem}>Tes koneksi</button>
                  <button className="btn pri" type="submit" disabled={on || !!problem}>{on ? "Sedang aktif" : `Pakai ${INFO[m].name}`}</button>
                </div>
                {problem && <p className="mu2" style={{ marginTop: 8, fontSize: 13 }}>{problem}</p>}
              </form>
            );
          })}
        </div>
      </div>

      <div className="card">
        <h2>Pengaturan di Poketo</h2>
        <ul className="mu" style={{ margin: "8px 0 0", paddingLeft: 18, lineHeight: 1.7 }}>
          <li>URL webhook (https), tempel di Poketo: <code>{webhook}</code></li>
          <li>Nominal minimal per invoice Rp {POKETO_MIN_AMOUNT.toLocaleString("id-ID")}. Paket yang harganya di bawah itu tidak bisa dibeli.</li>
          <li>Biaya gateway ditanggung pembeli, jadi kamu menerima harga paket penuh.</li>
          <li>Kunci disimpan terenkripsi di database dan tidak pernah ditampilkan utuh. Mengganti <code>APP_SECRET</code> membuat kunci tersimpan tidak terbaca, jadi isi ulang.</li>
          <li>Production butuh verifikasi identitas di Poketo; sebelum itu total penerimaan live dibatasi Rp 1.000.000.</li>
        </ul>
      </div>
    </>
  );
}
