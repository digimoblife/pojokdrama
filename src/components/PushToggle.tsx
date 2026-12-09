"use client";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";

type State = "loading" | "unsupported" | "off" | "on" | "denied" | "unavailable";

const toKey = (b64: string) => {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

/** Tombol aktif/nonaktif notifikasi balasan tiket di perangkat ini. */
export function PushToggle({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    let live = true;
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) { if (live) setState("unsupported"); return; }
      if (Notification.permission === "denied") { if (live) setState("denied"); return; }
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (live) setState(sub ? "on" : "off");
    })().catch(() => live && setState("unsupported"));
    return () => { live = false; };
  }, []);

  const enable = async () => {
    setBusy(true); setErr("");
    try {
      const k = await fetch("/api/push", { cache: "no-store" }).then((r) => r.json());
      if (!k.key) { setState("unavailable"); return; }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); return; }
      const reg = (await navigator.serviceWorker.getRegistration("/")) ?? (await navigator.serviceWorker.register("/sw.js"));
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(k.key) }));
      const res = await fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
      if (!res.ok) throw new Error();
      setState("on");
    } catch { setErr("Gagal mengaktifkan notifikasi. Coba lagi."); }
    finally { setBusy(false); }
  };

  const disable = async () => {
    setBusy(true); setErr("");
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
      setState("off");
    } catch { setErr("Gagal mematikan notifikasi."); }
    finally { setBusy(false); }
  };

  if (state === "loading" || state === "unavailable") return null;
  const msg = state === "unsupported" ? "Browser ini belum mendukung notifikasi. Di iPhone, pasang PojokDrama ke Layar Utama dulu (Bagikan → Tambah ke Layar Utama)."
    : state === "denied" ? "Notifikasi diblokir di pengaturan browser. Izinkan dulu untuk situs ini."
    : state === "on" ? "Notifikasi aktif: kamu diberi tahu saat admin membalas tiket."
    : "Dapatkan pemberitahuan di perangkat ini saat admin membalas tiket.";
  return (
    <div className="fnote" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: compact ? 10 : 14 }}>
      <Icon name="alert" /><span style={{ flex: "1 1 220px" }}>{msg}{err && <b style={{ color: "#dc2626" }}> {err}</b>}</span>
      {state === "off" && <button className="btn pri" onClick={enable} disabled={busy}>Aktifkan</button>}
      {state === "on" && <button className="btn gh" onClick={disable} disabled={busy}>Matikan</button>}
    </div>
  );
}
