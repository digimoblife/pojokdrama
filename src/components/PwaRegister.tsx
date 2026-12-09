"use client";
import { useEffect, useState } from "react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

export function PwaRegister() {
  const [ev, setEv] = useState<InstallEvent | null>(null);

  useEffect(() => {
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      if (localStorage.getItem("pwa_dismissed")) return;
      setEv(e as InstallEvent);
    };
    const onInstalled = () => setEv(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!ev) return null;
  return (
    <div role="dialog" aria-label="Pasang aplikasi" style={{ position: "fixed", left: 12, right: 12, bottom: 12, zIndex: 60, maxWidth: 420, margin: "0 auto", display: "flex", gap: 10, alignItems: "center", padding: "12px 14px", borderRadius: 14, background: "var(--sf, #1b1217)", border: "1px solid var(--bd, #333)", boxShadow: "0 8px 30px rgba(0,0,0,.4)" }}>
      <span style={{ flex: 1, fontSize: 14 }}>Pasang PojokDrama di layar utama HP</span>
      <button type="button" className="btn pri" onClick={async () => { await ev.prompt(); await ev.userChoice; setEv(null); }}>Pasang</button>
      <button type="button" aria-label="Tutup" onClick={() => { localStorage.setItem("pwa_dismissed", "1"); setEv(null); }} style={{ background: "none", border: 0, color: "inherit", fontSize: 20, cursor: "pointer" }}>×</button>
    </div>
  );
}
