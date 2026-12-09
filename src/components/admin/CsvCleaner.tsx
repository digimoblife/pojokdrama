"use client";

import { useState, useTransition } from "react";
import { uploadImport } from "@/app/dashboard/admin/actions";
import { cleanRows, parseCsvText, toCsvText, type CleanResult } from "@/lib/csv-cleaner";

export function CsvCleaner() {
  const [res, setRes] = useState<CleanResult | null>(null);
  const [name, setName] = useState("hasil-rapi.csv");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();

  async function onFile(f: File | undefined) {
    if (!f) return;
    setErr(""); setRes(null);
    try {
      const r = cleanRows(parseCsvText(await f.text()));
      if (!r.rows.length) { setErr("Tidak ada baris data di berkas."); return; }
      setRes(r);
      setName(f.name.replace(/\.(csv|txt)$/i, "") + "-rapi.csv");
    } catch {
      setErr("Berkas tidak dapat dibaca.");
    }
  }

  function download() {
    if (!res) return;
    const blob = new Blob([toCsvText([res.header, ...res.rows])], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // Kirim hasil rapi ke alur impor yang sama dengan form unggah, lalu pindah ke halaman pratinjau.
  function toPreview() {
    if (!res) return;
    const fd = new FormData();
    fd.set("file", new File([toCsvText([res.header, ...res.rows])], name, { type: "text/csv" }));
    start(() => uploadImport(fd));
  }

  return (
    <>
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="dz">
          <p><b>Pilih berkas .csv sumber</b>. Diproses di browser, belum disimpan ke katalog.</p>
          <input type="file" accept=".csv,.txt,text/csv" aria-label="Berkas CSV sumber" onChange={(e) => onFile(e.target.files?.[0])} />
        </div>
      </div>
      {err && <div className="note" role="alert" style={{ borderColor: "var(--dt)", color: "var(--dt)" }}>{err}</div>}
      {res && (
        <>
          <div className="tools" style={{ marginBottom: 12, alignItems: "center" }}>
            <button className="btn gh" type="button" onClick={download}>Unduh CSV rapi</button>
            <button className="btn pri" type="button" onClick={toPreview} disabled={pending}>{pending ? "Memproses…" : "Rapikan dan lanjut ke pratinjau impor"}</button>
            <span className="mu2"><b>{res.rows.length}</b> baris diproses</span>
          </div>
          {(res.missing.length > 0 || res.extra.length > 0 || res.notes.length > 0) && (
            <div className="note">
              {res.missing.length > 0 && <div>Kolom tidak ada di berkas sumber (dikosongkan): <b>{res.missing.join(", ")}</b></div>}
              {res.extra.length > 0 && <div>Kolom di luar templat (dibuang): <b>{res.extra.join(", ")}</b></div>}
              {res.notes.length > 0 && (
                <>
                  <div><b>{res.notes.length}</b> perhatian pada URL:</div>
                  <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                    {res.notes.slice(0, 20).map((n, i) => <li key={i}>Baris {n.line}: {n.msg}</li>)}
                  </ul>
                  {res.notes.length > 20 && <div>…dan {res.notes.length - 20} lainnya.</div>}
                </>
              )}
            </div>
          )}
          <div className="tw" style={{ maxHeight: "60vh", overflow: "auto" }}><table>
            <thead><tr>{res.header.map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {res.rows.slice(0, 200).map((r, i) => (
                <tr key={i}>{r.map((c, j) => <td key={j} title={c} style={{ maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c}</td>)}</tr>
              ))}
            </tbody>
          </table></div>
          {res.rows.length > 200 && <p className="mu2">Pratinjau menampilkan 200 baris pertama. Berkas unduhan berisi semua baris.</p>}
        </>
      )}
    </>
  );
}
