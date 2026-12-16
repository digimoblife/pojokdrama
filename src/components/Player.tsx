"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "./Icon";
import { Select } from "./Select";
import { localPos, markDone, saveProg } from "@/lib/progress";

type Quality = "480" | "720";
type Me = { promo?: { from: number } | null; role: "guest" | "free" | "premium"; quota: { used: number; limit: number | null }; freeEpisodes: number; freeQuota: number };
type Block = "quota" | "ip_limit" | "premium_quality" | "premium_episode" | "revoked" | "not_found" | "error" | "rate_limited" | "age_required";
type Sess = { id: number; commitSeconds: number };

const fmt = (s: number) => {
  if (!isFinite(s) || s < 0) s = 0;
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.floor(s % 60);
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(x).padStart(2, "0")}`;
};
const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

export function Player({ titleId, slug, name, type, episode, hue, label, letter, poster, nextHref, autoStart, single = false }: {
  titleId: number; slug: string; name: string; type: "film" | "series"; episode: number; hue: number; label: string; letter: string; poster?: string | null;
  nextHref: string | null; autoStart: boolean;
  /** 480 dan 720 memakai berkas yang sama: satu kualitas saja, tanpa pilihan 480p/720p. */
  single?: boolean;
}) {
  const router = useRouter();
  const path = usePathname();
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [sess, setSess] = useState<Sess | null>(null);
  const [busy, setBusy] = useState(false);
  const [block, setBlock] = useState<Block | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);
  const [vol, setVol] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [quality, setQuality] = useState<Quality>("480");
  const [auto, setAuto] = useState(true);
  const [full, setFull] = useState(false);
  const [committed, setCommitted] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [fx, setFx] = useState<{ side: "l" | "r"; n: number } | null>(null);
  const [out, setOut] = useState(false);
  const [miniOff, setMiniOff] = useState(false);
  const [resumeAt, setResumeAt] = useState(0);
  const sw = useRef<HTMLDivElement>(null);
  const tap = useRef({ t: 0, side: "" as "" | "l" | "r" | "c", timer: 0, fxTimer: 0 });
  // Nilai yang dibaca timer dan event tanpa memicu render ulang.
  const r = useRef({ watched: 0, lastT: 0, pos: -1, seekTo: 0, retried: false, sess: null as Sess | null, lastSave: 0, done: false, autoFull: false });

  const coarse = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  const enterFull = useCallback(() => {
    const el = box.current;
    if (el?.requestFullscreen) el.requestFullscreen().catch(() => {});
    else (video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null)?.webkitEnterFullscreen?.(); // iPhone: hanya video yang bisa layar penuh
  }, []);

  const premium = me?.role === "premium";

  useEffect(() => {
    let live = true;
    fetch(`/api/me?title=${titleId}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((d: Me | null) => {
        if (!live || !d) return;
        setMe(d);
        { const t = localPos(titleId, episode); if (t > 5) setResumeAt(t); }
        try {
          if (localStorage.getItem("autoplay") === "0") setAuto(false);
          const sp = Number(localStorage.getItem("speed"));
          if (SPEEDS.includes(sp)) setSpeed(sp);
          if (!single && d.role === "premium" && localStorage.getItem("quality") === "720") setQuality("720");
        } catch {}
      })
      .catch(() => {});
    return () => { live = false; };
  }, [titleId, episode, single]);

  const beat = useCallback(async (stopped = false): Promise<"ok" | "revoked" | null> => {
    const s = r.current.sess, v = video.current;
    if (!s) return null;
    // Posisi disimpan di ref karena elemen video sudah dilepas saat komponen dibongkar.
    const body = JSON.stringify({ sessionId: s.id, watched: Math.floor(r.current.watched), position: Math.floor(r.current.pos), stopped });
    if (stopped && navigator.sendBeacon) {
      navigator.sendBeacon("/api/play/heartbeat", new Blob([body], { type: "application/json" }));
      return null;
    }
    const res = await fetch("/api/play/heartbeat", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => null);
    if (!res) return null;
    if (res.status === 409) {
      v?.pause();
      r.current.sess = null; setSess(null);
      setBlock("revoked");
      return "revoked";
    }
    if (res.ok) {
      const d = await res.json();
      if (d.quota) setMe((m) => (m ? { ...m, quota: d.quota } : m));
      if (d.committed) setCommitted(true);
    }
    return res.ok ? "ok" : null;
  }, []);

  /** Minta token dan mulai/lanjutkan pemutaran. `at` = posisi awal (detik). */
  const start = useCallback(async (q: Quality, at = 0) => {
    if (busy) return;
    if (q === "720" && !premium) { setBlock("premium_quality"); return; }
    setBusy(true); setBlock(null);
    const res = await fetch("/api/play", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ titleId, episode: type === "film" ? 0 : episode, quality: q }),
    }).catch(() => null);
    setBusy(false);
    if (!res) { setBlock("error"); return; }
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBlock((["quota", "ip_limit", "premium_quality", "premium_episode", "not_found", "rate_limited", "age_required"].includes(d.error) ? d.error : "error") as Block);
      if (d.error === "premium_quality") setQuality("480");
      return;
    }
    const s = { id: d.sessionId, commitSeconds: d.commitSeconds };
    r.current.sess = s; setSess(s);
    r.current.seekTo = at || d.resumeAt || localPos(titleId, episode) || 0;
    setQuality(q);
    setMe((m) => (m ? { ...m, quota: d.quota } : m));
    const v = video.current!;
    v.src = d.playUrl;
    v.playbackRate = speed;
    try { const sv = Number(localStorage.getItem("volume")); if (localStorage.getItem("volume") !== null && sv >= 0 && sv <= 1) v.volume = sv; } catch {}
    v.play().catch(() => {});
  }, [busy, premium, titleId, type, episode, speed]);

  // Heartbeat tiap 30 detik selama ada sesi; laporan berhenti saat halaman ditutup.
  useEffect(() => {
    if (!sess) return;
    const id = setInterval(() => beat(), 30000);
    const onHide = () => { beat(true); video.current?.pause(); r.current.sess = null; setSess(null); };
    addEventListener("pagehide", onHide);
    return () => { clearInterval(id); removeEventListener("pagehide", onHide); };
  }, [sess, beat]);

  // Simpan progres tonton di perangkat (untuk "Lanjutkan Menonton" dan tanda episode ditonton).
  const saveNow = useCallback(() => {
    const v = video.current;
    if (!v || r.current.done || !isFinite(v.duration) || v.currentTime < 5) return;
    saveProg({ id: titleId, slug, type, title: name, poster: poster ?? null, hue }, episode, v.currentTime, v.duration);
    r.current.lastSave = Date.now();
  }, [titleId, slug, type, name, poster, hue, episode]);
  useEffect(() => {
    const f = () => saveNow();
    addEventListener("pagehide", f);
    return () => { removeEventListener("pagehide", f); saveNow(); };
  }, [saveNow]);

  const finishEp = useCallback(() => {
    if (r.current.done) return;
    r.current.done = true;
    markDone({ id: titleId, slug, type, title: name, poster: poster ?? null, hue }, episode, type === "series" && nextHref ? episode + 1 : null);
  }, [titleId, slug, type, name, poster, hue, episode, nextHref]);

  // Pindah episode di dalam aplikasi: laporkan sesi lama berhenti.
  useEffect(() => () => { if (r.current.sess) beat(true); }, [beat]);

  // Putar otomatis setelah pindah dari episode sebelumnya (?play=1).
  const autoDone = useRef(false);
  useEffect(() => {
    if (autoStart && me && !autoDone.current) { autoDone.current = true; start(me.role === "premium" ? quality : "480");
      try { if (sessionStorage.getItem("pd_full") === "1") { sessionStorage.removeItem("pd_full"); enterFull(); } } catch {}
    }
  }, [autoStart, me, start, quality, enterFull]);

  useEffect(() => {
    const f = () => {
      const on = document.fullscreenElement === box.current;
      setFull(on);
      if (coarse()) {
        // Layar penuh di HP selalu landscape; keluar layar penuh melepas kuncinya.
        try { if (on) (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.("landscape")?.catch(() => {}); else screen.orientation?.unlock?.(); } catch {}
      }
      if (!on) r.current.autoFull = false;
    };
    document.addEventListener("fullscreenchange", f);
    // Putar HP ke landscape saat menonton: masuk layar penuh; kembali ke portrait: keluar (hanya bila kita yang memasukkan).
    const so = typeof screen !== "undefined" ? screen.orientation : undefined;
    const rot = () => {
      if (!coarse() || !so) return;
      const land = so.type.startsWith("landscape");
      if (land && r.current.sess && !document.fullscreenElement) { r.current.autoFull = true; enterFull(); }
      else if (!land && r.current.autoFull && document.fullscreenElement) { r.current.autoFull = false; document.exitFullscreen().catch(() => {}); }
    };
    so?.addEventListener?.("change", rot);
    return () => { document.removeEventListener("fullscreenchange", f); so?.removeEventListener?.("change", rot); };
  }, [enterFull]);

  // Mini player: saat pemutar tergulir keluar layar (HP), video menempel di pojok kanan bawah.
  useEffect(() => {
    const el = sw.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([en]) => { setOut(!en.isIntersecting); if (en.isIntersecting) setMiniOff(false); }, { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const isMini = out && !!sess && !full && !miniOff;

  // Hitung mundur episode berikutnya.
  const goNext = useCallback(() => {
    if (!nextHref) return;
    try { if (document.fullscreenElement) sessionStorage.setItem("pd_full", "1"); } catch {}
    router.push(`${nextHref}&play=1`);
  }, [nextHref, router]);
  useEffect(() => {
    if (count === null) return;
    if (count <= 0) { goNext(); return; }
    const id = setTimeout(() => setCount((c) => (c === null ? null : c - 1)), 1000);
    return () => clearTimeout(id);
  }, [count, goNext]);

  const toggle = () => {
    const v = video.current!;
    if (!sess) { start(premium ? quality : "480"); return; }
    if (v.paused) v.play().catch(() => {}); else v.pause();
  };
  const seek = (t: number) => { const v = video.current!; if (!sess || !dur) return; v.currentTime = Math.max(0, Math.min(dur - 0.5, t)); };
  const pickQuality = (q: Quality) => {
    if (q === quality && sess) return;
    if (q === "720" && !premium) { setBlock("premium_quality"); return; }
    try { localStorage.setItem("quality", q); } catch {}
    if (sess) start(q, video.current!.currentTime);
    else setQuality(q);
  };
  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else enterFull();
  };
  const scrollBack = () => box.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  /** Ketuk 1x = putar/jeda. HP: ketuk 2x kiri/kanan = mundur/maju 10 detik, ketuk 2x tengah = layar penuh. */
  const onScreenTap = (e: React.MouseEvent<HTMLVideoElement>) => {
    if (isMini) { scrollBack(); return; }
    if (!sess) return;
    if (!coarse()) { toggle(); return; }
    const rc = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rc.left) / rc.width;
    const side = x < 0.35 ? "l" : x > 0.65 ? "r" : "c";
    const now = Date.now(), tp = tap.current;
    window.clearTimeout(tp.timer);
    if (now - tp.t < 320 && tp.side === side) {
      if (side === "c") { tp.t = 0; fullscreen(); return; }
      tp.t = now;
      seek(video.current!.currentTime + (side === "r" ? 10 : -10));
      setFx((f) => (f && f.side === side ? { side, n: f.n + 10 } : { side, n: 10 }));
      window.clearTimeout(tp.fxTimer);
      tp.fxTimer = window.setTimeout(() => setFx(null), 700);
      return;
    }
    tp.t = now; tp.side = side;
    tp.timer = window.setTimeout(toggle, 300);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input,select,a")) return;
    const v = video.current!;
    if (e.key === " " || e.key === "k") { e.preventDefault(); toggle(); }
    else if (e.key === "ArrowRight") { e.preventDefault(); seek(v.currentTime + 10); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); seek(v.currentTime - 10); }
    else if (e.key === "f") fullscreen();
    else if (e.key === "m") { v.muted = !v.muted; setMuted(v.muted); }
  };

  const here = path + (type === "series" ? `?ep=${episode}` : "");
  const daftar = `/masuk?tab=daftar&next=${encodeURIComponent(here)}`;
  const BLOCKS: Record<Block, { badge: string; h: string; p: string; acts: React.ReactNode }> = {
    quota: me?.role === "guest"
      ? { badge: "Kuota tamu habis", h: "Kuota tamu hari ini sudah terpakai", p: `Tamu bisa menonton ${me.quota.limit} judul per hari. Daftar gratis untuk ${me.freeQuota} kuota per hari. Kuota reset pukul 00:00 WIB.`,
          acts: <><Link className="btn pri lg" href={daftar}>Daftar gratis</Link><Link className="btn gh lg" href="/harga">Lihat paket premium</Link></> }
      : { badge: "Kuota habis", h: "Kuota hari ini sudah terpakai", p: "Upgrade ke premium untuk menonton tanpa batas kuota dan dengan kualitas 720p. Kuota gratis reset pukul 00:00 WIB.",
          acts: <Link className="btn pre lg" href="/harga"><Icon name="crown" />Lihat paket premium</Link> },
    ip_limit: { badge: "Batas jaringan", h: "Batas tamu dari jaringan ini tercapai", p: "Masuk atau daftar akun gratis untuk melanjutkan menonton hari ini.",
      acts: <><Link className="btn pri lg" href={daftar}>Daftar gratis</Link><Link className="btn gh lg" href={`/masuk?next=${encodeURIComponent(here)}`}>Masuk</Link></> },
    premium_episode: { badge: "Khusus premium", h: `Episode ${episode} khusus premium`, p: `Tamu dan akun gratis dapat menonton episode 1 sampai ${me?.freeEpisodes ?? 3}. Kuota kamu tidak terpakai.`,
      acts: <Link className="btn pre lg" href="/harga"><Icon name="crown" />Lihat paket premium</Link> },
    premium_quality: { badge: "Khusus premium", h: "Kualitas 720p khusus premium", p: "Akun premium dapat memilih 480p atau 720p. Kamu tetap bisa menonton dalam 480p.",
      acts: <><Link className="btn pre lg" href="/harga"><Icon name="crown" />Lihat paket premium</Link><button className="btn gh lg" onClick={() => setBlock(null)}>Tetap 480p</button></> },
    revoked: { badge: "Sesi berakhir", h: "Akun kamu sedang dipakai di perangkat lain", p: "Satu akun hanya dapat memutar satu video sekaligus.",
      acts: <button className="btn pri lg" onClick={() => start(quality, Math.max(0, r.current.pos))}>Putar di sini</button> },
    not_found: { badge: "Tidak tersedia", h: "Video belum tersedia", p: "Video untuk bagian ini belum ada. Coba lagi nanti.", acts: null },
    age_required: { badge: "18+", h: "Konfirmasi usia diperlukan", p: "Konten ini khusus penonton 18 tahun ke atas. Muat ulang halaman lalu konfirmasi usiamu.",
      acts: <button className="btn pri lg" onClick={() => location.reload()}>Muat ulang</button> },
    rate_limited: { badge: "Terlalu cepat", h: "Terlalu banyak permintaan", p: "Tunggu beberapa menit lalu coba lagi.", acts: null },
    error: { badge: "Gangguan", h: "Video tidak dapat diputar", p: "Terjadi gangguan saat memuat video. Coba lagi sebentar lagi.",
      acts: <button className="btn pri lg" onClick={() => start(quality, Math.max(0, r.current.pos))}>Coba lagi</button> },
  };
  const b = block ? BLOCKS[block] : null;
  const pct = dur ? (time / dur) * 100 : 0;

  return (
    <div className={`player${full ? " full" : ""}`} ref={box} style={{ "--h": hue } as CSSProperties} tabIndex={-1} onKeyDown={onKey}>
      <div className="sw" ref={sw}>
      <div className={`screen${isMini ? " mini" : ""}`}>
        <video
          ref={video} preload="none" playsInline className={sess ? "on" : ""}
          onClick={onScreenTap}
          onPlay={() => setPlaying(true)}
          onPlaying={() => { r.current.retried = false; }}
          onPause={() => { setPlaying(false); saveNow(); }}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget; setDur(v.duration);
            const t = r.current.seekTo; r.current.seekTo = 0;
            if (t > 5 && t < v.duration - 20) v.currentTime = t;
            r.current.lastT = v.currentTime;
          }}
          onTimeUpdate={(e) => {
            const v = e.currentTarget, d = v.currentTime - r.current.lastT;
            if (!v.paused && !v.seeking && d > 0 && d < 3) r.current.watched += d / (v.playbackRate || 1);
            r.current.lastT = v.currentTime;
            r.current.pos = v.currentTime;
            setTime(v.currentTime);
            if (!r.current.done && v.duration > 60 && v.duration - v.currentTime < 20) finishEp();
            else if (Date.now() - r.current.lastSave > 5000) saveNow();
            // Ambang kuota: lapor segera saat tercapai agar status "terpakai" tampil.
            const s = r.current.sess;
            if (s && !committed && r.current.watched >= s.commitSeconds) { setCommitted(true); beat(); }
          }}
          onSeeked={(e) => { r.current.lastT = e.currentTarget.currentTime; }}
          onVolumeChange={(e) => { setVol(e.currentTarget.volume); setMuted(e.currentTarget.muted); }}
          onEnded={() => {
            beat();
            finishEp();
            if (auto && nextHref) setCount(5);
          }}
          onError={() => {
            // Token kedaluwarsa atau sesi dicabut di server: minta token baru sekali (tanpa kuota tambahan).
            // Cek dulu lewat heartbeat: bila sesi dicabut karena perangkat lain, jangan merebut kembali stream.
            if (!r.current.sess) return;
            const at = r.current.pos > 0 ? r.current.pos : 0;
            beat().then((st) => {
              if (st === "revoked") return;
              if (!r.current.retried) { r.current.retried = true; start(quality, at); }
              else { r.current.sess = null; setSess(null); setBlock("error"); }
            });
          }}
        />
        {!sess && (
          <>
            {poster ? (
              <>
                <div className="bg img" style={{ backgroundImage: `url(${poster})` }} />
                {/* eslint-disable-next-line @next/next/no-img-element -- poster WebP dari server kita */}
                <img className="pv" src={poster} alt="" width={400} height={600} />
              </>
            ) : (<><div className="bg" /><span className="big" aria-hidden="true">{letter}</span></>)}
            <button className="playbig" onClick={toggle} aria-label="Putar" disabled={busy}>{busy ? <span className="spin" /> : <Icon name="play" />}</button>
          </>
        )}
        <div className="cap"><span>{label}</span>{sess && !single && <span>{quality}p</span>}{!sess && resumeAt > 5 && <span>Lanjut dari {fmt(resumeAt)}</span>}</div>
        {fx && <div className={`tapfx ${fx.side}`} aria-hidden="true">{fx.side === "l" ? "« " : ""}{fx.n} dtk{fx.side === "r" ? " »" : ""}</div>}
        {isMini && (
          <div className="minictl">
            <button aria-label={playing ? "Jeda" : "Putar"} onClick={(e) => { e.stopPropagation(); toggle(); }}><Icon name={playing ? "pause" : "play"} /></button>
            <button aria-label="Tutup pemutar mini" onClick={(e) => { e.stopPropagation(); video.current?.pause(); setMiniOff(true); }}><Icon name="x" /></button>
          </div>
        )}
        {count !== null && nextHref && (
          <div className="nextup" role="dialog" aria-label="Episode berikutnya">
            <div>
              <span className="badge b-pk">Berikutnya</span>
              <h2>Episode {episode + 1} dimulai dalam {count} detik</h2>
              <div className="pacts">
                <button className="btn pri lg" onClick={goNext}>Putar sekarang</button>
                <button className="btn gh lg" onClick={() => setCount(null)}>Batal</button>
              </div>
            </div>
          </div>
        )}
        {b && (
          <div className="pblock" role="dialog" aria-label={b.h}>
            <div>
              <span className="badge b-pk">{b.badge}</span>
              <h2>{b.h}</h2>
              <p>{b.p}</p>
              {me?.promo && (block === "quota" || block === "premium_episode" || block === "premium_quality") && (
                <p className="promonote"><Icon name="crown" />Pengguna baru: Premium mulai Rp {me.promo.from.toLocaleString("id-ID")} untuk pembelian pertama.</p>
              )}
              <div className="pacts">{b.acts}</div>
              {block !== "revoked" && <button className="x" aria-label="Tutup" onClick={() => setBlock(null)}><Icon name="x" /></button>}
            </div>
          </div>
        )}
      </div>
      </div>
      <div className="ctl">
        <button className="btn gh sq" onClick={toggle} aria-label={playing ? "Jeda" : "Putar"} disabled={busy}><Icon name={playing ? "pause" : "play"} /></button>
        <span className="tm">{fmt(time)} / {fmt(dur)}</span>
        <input className="rng tk" type="range" min={0} max={dur || 1} step={1} value={time} aria-label="Posisi" disabled={!sess || !dur}
          style={{ "--p": `${pct}%` } as CSSProperties} onChange={(e) => seek(Number(e.target.value))} />
        <span className="vol">
          <button className="btn gh sq" aria-label={muted ? "Bunyikan" : "Bisukan"} onClick={() => { const v = video.current!; v.muted = !v.muted; }}>
            <Icon name={muted || vol === 0 ? "mute" : "volume"} />
          </button>
          <input className="rng" type="range" min={0} max={1} step={0.05} value={muted ? 0 : vol} aria-label="Volume"
            style={{ "--p": `${(muted ? 0 : vol) * 100}%` } as CSSProperties}
            onChange={(e) => { const v = video.current!; v.volume = Number(e.target.value); v.muted = v.volume === 0; try { localStorage.setItem("volume", String(v.volume)); } catch {} }} />
        </span>
        {!single && <span className="seg" role="group" aria-label="Kualitas">
          <button className={quality === "480" ? "on" : ""} aria-pressed={quality === "480"} onClick={() => pickQuality("480")}>480p</button>
          <button className={quality === "720" ? "on" : ""} aria-pressed={quality === "720"} onClick={() => pickQuality("720")}><Icon name={premium ? "crown" : "lock"} />720p</button>
        </span>}
        <Select className="spd" ariaLabel="Kecepatan" value={String(speed)} options={SPEEDS.map((s) => ({ value: String(s), label: `${s}x` }))}
          onChange={(v) => { const s = Number(v); setSpeed(s); try { localStorage.setItem("speed", String(s)); } catch {} if (video.current) video.current.playbackRate = s; }} />
        <Link className="btn gh sq" href={`/bantuan/lapor?judul=${titleId}${type === "series" ? `&ep=${episode}` : ""}${sess ? `&q=${quality}&at=${Math.floor(time)}` : ""}`} aria-label="Laporkan masalah video" title="Laporkan masalah video"><Icon name="alert" /></Link>
        {nextHref && <Link className="btn gh sq" href={`${nextHref}&play=1`} aria-label="Episode berikutnya" title="Episode berikutnya"><Icon name="next" /></Link>}
        <button className="btn gh sq" onClick={fullscreen} aria-label={full ? "Keluar layar penuh" : "Layar penuh"}><Icon name={full ? "shrink" : "expand"} /></button>
      </div>
      <div className="qrow">
        {!me ? <span>&nbsp;</span> : premium ? (
          <span className="pq"><Icon name="crown" />{single ? "Premium aktif: tanpa batas kuota." : "Premium aktif: tanpa batas kuota, 480p dan 720p."}</span>
        ) : (
          <>
            <span className="qdots" aria-hidden="true">{Array.from({ length: me.quota.limit ?? 0 }, (_, i) => <i key={i} className={i < me.quota.used ? "u" : ""} />)}</span>
            <span>Kuota hari ini: <b>{me.quota.used} dari {me.quota.limit}</b>{sess && !committed ? ` · terpakai setelah ditonton ${Math.round(sess.commitSeconds / 60)} menit` : ""}</span>
            {me.role === "guest"
              ? <Link className="ql" href={daftar}>Daftar untuk {me.freeQuota} kuota</Link>
              : <Link className="badge b-pre upb ql" href="/harga"><Icon name="crown" />{me.promo ? `Premium mulai Rp ${me.promo.from.toLocaleString("id-ID")}` : "Belum berlangganan Premium"}</Link>}
          </>
        )}
        {type === "series" && (
          <label className="apl"><input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); try { localStorage.setItem("autoplay", e.target.checked ? "1" : "0"); } catch {} }} />Putar otomatis</label>
        )}
      </div>
    </div>
  );
}
