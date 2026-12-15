"use client";
import { useActionState } from "react";
import { makeToken, type TokenState } from "@/app/dashboard/admin/(panel)/integrasi/actions";

const SCOPES = [
  ["catalog:read", "Baca katalog dan riwayat"],
  ["catalog:preview", "Preview sinkronisasi"],
  ["catalog:write", "Commit, pemetaan, rollback"],
] as const;

export function TokenForm() {
  const [state, action, pending] = useActionState<TokenState, FormData>(makeToken, null);
  return (
    <form action={action} className="card" style={{ marginTop: 14 }}>
      <h2>Buat token baru</h2>
      {state?.token && (
        <div className="notice" role="status" style={{ margin: "10px 0", padding: 12, border: "1px solid var(--pb)", background: "var(--ps)", borderRadius: 10 }}>
          <b>Token &quot;{state.name}&quot; dibuat.</b> Salin sekarang: token ini tidak akan ditampilkan lagi.
          <input className="fi" readOnly value={state.token} onFocus={(e) => e.currentTarget.select()} style={{ marginTop: 8, fontFamily: "monospace" }} aria-label="Token baru" />
        </div>
      )}
      {state?.error && <p className="err" role="alert" style={{ color: "var(--dt)" }}>{state.error}</p>}
      <div className="fgrid">
        <label className="fr">Nama<input className="fi" name="name" placeholder="Muse produksi" required maxLength={80} /></label>
        <label className="fr">Masa berlaku (hari)<input className="fi" name="days" type="number" min={0} max={3650} defaultValue={90} /><small>0 = tanpa batas</small></label>
      </div>
      <div style={{ display: "grid", gap: 6, margin: "10px 0" }}>
        {SCOPES.map(([s, d]) => (
          <label key={s} style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="checkbox" name={`scope:${s}`} defaultChecked={s !== "catalog:write"} /> <code>{s}</code> <span className="mu">{d}</span>
          </label>
        ))}
      </div>
      <button className="btn pri" type="submit" disabled={pending}>{pending ? "Membuat…" : "Buat token"}</button>
    </form>
  );
}
