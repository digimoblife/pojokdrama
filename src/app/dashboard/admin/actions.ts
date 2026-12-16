"use server";

import { and, count, eq, isNotNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { CATEGORIES, type Category } from "@/db/schema";
import {
  ADMIN_PATH, audit, clientIp, endAdminSession, loginBlocked, loginFailed, loginOk,
  requireAdmin, startAdminSession,
} from "@/lib/admin-auth";
import { verifyPassword } from "@/lib/password";
import { COUNTRY_BY_CATEGORY, parseImport, parseReleaseDate, splitCast, type ImportResult, type TitlePlan } from "@/lib/import";
import { commitImport } from "@/lib/import-commit";
import { createHash } from "node:crypto";
import { mkdir, rename, unlink, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { getPopup, savePopupConfig } from "@/lib/popup";
import { POPUP_URL, parsePopupLink, type PopupConfig } from "@/lib/popup-core";
import path from "node:path";
import { POSTER_FILE, posterDir, processTitlePoster, runPosterQueue } from "@/lib/posters";
import { checkVideoUrl } from "@/lib/url-check";
import { sourceRows } from "@/lib/admin-data";
import { apiKeyPrefix, credOf, getPaymentMode, loadCreds, problemOf, saveCred, setPaymentMode, WEBHOOK_PREFIX, type Mode } from "@/lib/payment-config";
import { pingKey, POKETO_MIN_AMOUNT } from "@/lib/poketo";
import { SAWERIA_MIN_AMOUNT, validUsername, workerCfg } from "@/lib/saweria";
import { getProvider, loadSaweria, saveSaweriaStreamKey, saveSaweriaUsername, setProvider, type Provider } from "@/lib/saweria-config";
import { grantMembership, revokeMembership } from "@/lib/membership";
import { sendResetLink } from "@/lib/reset";
import { isNull } from "drizzle-orm";
import { SETTING_DEFAULTS, setSetting, type SettingKey } from "@/lib/settings";
import { sendPushToUser } from "@/lib/push";
import { GA4_RE, VERIFY_RE, getSeo, setSeo, verificationCode, type SeoKey } from "@/lib/seo";

const MAX_FILE = 8 * 1024 * 1024;
const HTTP = /^https?:\/\//i;
const MP4 = /\.mp4(\?.*)?$/i;

function go(path: string, flash: { ok?: string; err?: string }): never {
  const p = new URLSearchParams();
  if (flash.ok) p.set("ok", flash.ok);
  if (flash.err) p.set("err", flash.err);
  redirect(`${path}${path.includes("?") ? "&" : "?"}${p}`);
}
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
function refresh() { revalidatePath("/", "layout"); revalidatePath("/sitemap.xml"); }

/* ---------- login / logout ---------- */

export async function login(formData: FormData) {
  const email = str(formData, "email").toLowerCase();
  const password = String(formData.get("password") ?? "");
  const key = `${await clientIp()}|${email}`;
  if (loginBlocked(key)) go(`${ADMIN_PATH}/login`, { err: "Terlalu banyak percobaan. Coba lagi dalam 10 menit." });
  const [u] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
  const ok = await verifyPassword(password, u?.passwordHash ?? null);
  if (!u || !ok || u.role !== "admin" || u.isBanned) {
    loginFailed(key);
    go(`${ADMIN_PATH}/login`, { err: "Email atau kata sandi salah." });
  }
  loginOk(key);
  await startAdminSession(u.id);
  await audit(u.id, "Masuk dashboard admin");
  redirect(ADMIN_PATH);
}

export async function logout() {
  await endAdminSession();
  redirect(`${ADMIN_PATH}/login`);
}

/* ---------- impor ---------- */

export async function uploadImport(formData: FormData) {
  const admin = await requireAdmin();
  const file = formData.get("file");
  const back = `${ADMIN_PATH}/katalog/impor`;
  if (!(file instanceof File) || file.size === 0) go(back, { err: "Pilih berkas .csv atau .json terlebih dahulu." });
  if (file.size > MAX_FILE) go(back, { err: "Berkas terlalu besar (maksimal 8 MB). Bagi menjadi beberapa berkas." });
  const name = file.name.slice(0, 200);
  const lower = name.toLowerCase();
  const format = lower.endsWith(".json") ? "json" : lower.endsWith(".csv") || lower.endsWith(".txt") ? "csv" : null;
  if (!format) go(back, { err: "Format berkas harus .csv atau .json." });

  const result: ImportResult = parseImport(await file.text(), format);
  if ("error" in result) go(back, { err: result.error });

  const [job] = await db.insert(schema.importJobs).values({
    adminId: admin.id, fileName: name, format, status: "preview",
    rowsRead: result.rowsRead, titlesCount: result.titles.length, rejectedCount: result.rejected.length,
    report: { titles: result.titles, rejected: result.rejected },
  }).returning({ id: schema.importJobs.id });
  redirect(`${back}/${job.id}`);
}

export async function commitImportJob(formData: FormData) {
  const admin = await requireAdmin();
  const id = parseInt(str(formData, "jobId"), 10);
  const status = str(formData, "status") === "draft" ? "draft" : "published";
  const back = `${ADMIN_PATH}/katalog/impor/${id}`;
  // Klaim pekerjaan secara atomik supaya klik ganda tidak mengimpor dua kali.
  const [job] = await db.update(schema.importJobs).set({ status: "running" })
    .where(and(eq(schema.importJobs.id, id), eq(schema.importJobs.status, "preview"))).returning();
  if (!job) go(back, { err: "Pekerjaan impor ini sudah diproses atau tidak ditemukan." });
  const plan = ((job.report as { titles?: TitlePlan[] } | null)?.titles ?? []);
  try {
    const stats = await commitImport(plan, status);
    await db.update(schema.importJobs).set({
      status: "done", report: { ...(job.report as object), stats, publishStatus: status },
    }).where(eq(schema.importJobs.id, id));
    void runPosterQueue(); // unduh poster di latar belakang
    await audit(admin.id, `Impor katalog ${job.fileName}: ${stats.created} baru, ${stats.updated} diperbarui, ${stats.episodes} episode (status ${status === "published" ? "Terbit" : "Draft"})`, "import_job", id);
    refresh();
  } catch (e) {
    console.error("Impor gagal", e);
    await db.update(schema.importJobs).set({ status: "failed" }).where(eq(schema.importJobs.id, id));
    go(back, { err: "Impor gagal dan dibatalkan sepenuhnya (tidak ada data yang tersimpan). Lihat log server." });
  }
  redirect(`${back}`);
}

/* ---------- katalog ---------- */

export async function saveTitle(formData: FormData) {
  const admin = await requireAdmin();
  const id = parseInt(str(formData, "id"), 10);
  const back = `${ADMIN_PATH}/katalog/${id}`;
  const [t] = await db.select().from(schema.titles).where(eq(schema.titles.id, id)).limit(1);
  if (!t) go(`${ADMIN_PATH}/katalog`, { err: "Judul tidak ditemukan." });

  const title = str(formData, "title"), year = parseInt(str(formData, "year"), 10);
  const status = str(formData, "status");
  if (!title) go(back, { err: "Judul tidak boleh kosong." });
  if (!(year >= 1950 && year <= new Date().getFullYear() + 1)) go(back, { err: "Tahun tidak valid." });
  if (!["draft", "published", "hidden"].includes(status)) go(back, { err: "Status tidak valid." });
  const rd = str(formData, "releaseDate");
  const releaseDate = rd ? parseReleaseDate(rd) : null;
  if (rd && !releaseDate) go(back, { err: "Tanggal rilis tidak valid." });

  const category = str(formData, "category") || t.category;
  if (!(CATEGORIES as readonly string[]).includes(category)) go(back, { err: "Kategori tidak valid." });
  if (t.type === "series" && category.startsWith("Film ")) go(back, { err: "Serial tidak bisa dipindahkan ke kategori Film. Pilih kategori serial." });

  const set: Partial<typeof schema.titles.$inferInsert> = {
    title, year,
    ...(category !== t.category ? { category: category as Category, country: COUNTRY_BY_CATEGORY[category as Category] ?? t.country } : {}),
    director: str(formData, "director") || null,
    cast: splitCast(str(formData, "cast")),
    overview: str(formData, "overview") || null,
    // Sinopsis diubah admin: tandai supaya impor berikutnya tidak menimpanya.
    ...((str(formData, "overview") || null) !== t.overview ? { overviewEditedAt: new Date(), ...(t.overviewEditedAt ? {} : { overviewSource: t.overview }) } : {}),
    status: status as "draft" | "published" | "hidden",
    releaseDate,
  };
  if (t.type === "series") {
    const state = str(formData, "seriesState");
    const total = parseInt(str(formData, "totalEpisodes"), 10);
    if (state === "ongoing" || state === "complete") set.seriesState = state;
    if (total >= 1) set.totalEpisodes = total;
  } else {
    const rt = parseInt(str(formData, "runtime"), 10);
    set.runtimeMinutes = rt >= 1 ? rt : null;
  }
  if (status === "published" && !t.publishedAt) set.publishedAt = new Date();
  // Judul yang diterbitkan admin keluar dari karantina API sinkronisasi.
  if (status === "published") set.quarantineReason = null;

  try {
    await db.update(schema.titles).set(set).where(eq(schema.titles.id, id));
  } catch {
    go(back, { err: "Gagal menyimpan. Kombinasi judul, tahun, dan kategori sudah dipakai judul lain (hapus salah satunya bila itu duplikat)." });
  }
  await audit(admin.id, `Mengubah judul ${t.title}${title !== t.title ? ` menjadi ${title}` : ""}, status ${status}${category !== t.category ? `, kategori ${t.category} menjadi ${category}` : ""}`, "title", id,
    { title: t.title, year: t.year, status: t.status, category: t.category }, { title, year, status, category });
  refresh();
  go(back, { ok: "Perubahan disimpan." });
}

export async function saveSources(formData: FormData) {
  const admin = await requireAdmin();
  const id = parseInt(str(formData, "id"), 10);
  const back = `${ADMIN_PATH}/katalog/${id}`;
  const [t] = await db.select().from(schema.titles).where(eq(schema.titles.id, id)).limit(1);
  if (!t) go(`${ADMIN_PATH}/katalog`, { err: "Judul tidak ditemukan." });

  const rows = await sourceRows(id, t.type);
  const changes: { sourceId: number; url: string }[] = [];
  for (const r of rows) {
    const next = str(formData, `u_${r.sourceId}`);
    if (!next || next === r.url) continue;
    if (!HTTP.test(next)) go(back, { err: `${r.label} ${r.quality}p: URL harus diawali http:// atau https://` });
    if (/\s/.test(next) || !MP4.test(next)) go(back, { err: `${r.label} ${r.quality}p: URL harus menunjuk berkas .mp4` });
    changes.push({ sourceId: r.sourceId, url: next });
  }
  if (!changes.length) go(back, { ok: "Tidak ada URL yang berubah." });
  for (const c of changes) {
    // URL baru: status cek diulang dari awal.
    await db.update(schema.mediaSources).set({ originUrl: c.url, checkStatus: null, checkedAt: null }).where(eq(schema.mediaSources.id, c.sourceId));
  }
  await audit(admin.id, `Mengubah URL video ${t.title}: ${changes.length} sumber`, "title", id);
  go(back, { ok: `${changes.length} URL disimpan. Klik Cek URL untuk memastikan URL baru dapat dibuka.` });
}

export async function checkSources(formData: FormData) {
  const admin = await requireAdmin();
  const id = parseInt(str(formData, "id"), 10);
  const only = str(formData, "only"); // nomor episode, "0" untuk film, kosong = semua
  const back = `${ADMIN_PATH}/katalog/${id}`;
  const [t] = await db.select().from(schema.titles).where(eq(schema.titles.id, id)).limit(1);
  if (!t) go(`${ADMIN_PATH}/katalog`, { err: "Judul tidak ditemukan." });
  const rows = (await sourceRows(id, t.type)).filter((r) => only === "" || String(r.number) === only);
  let ok = 0, bad = 0;
  // Paralel dalam kelompok kecil agar tidak membebani origin.
  for (let i = 0; i < rows.length; i += 4) {
    await Promise.all(rows.slice(i, i + 4).map(async (r) => {
      const res = await checkVideoUrl(r.url);
      await db.update(schema.mediaSources).set({ checkStatus: res.ok ? "ok" : res.message, checkedAt: new Date() }).where(eq(schema.mediaSources.id, r.sourceId));
      if (res.ok) ok++; else bad++;
    }));
  }
  await audit(admin.id, `Cek URL video ${t.title}: ${ok} OK, ${bad} bermasalah`, "title", id);
  go(back, bad ? { err: `${bad} URL bermasalah, ${ok} OK.` } : { ok: `${ok} URL terbaca (200, video).` });
}

/** Hapus judul beserta episode, sumber video, favorit, dan riwayat tonton. Tidak bisa dibatalkan. */
export async function deleteTitle(formData: FormData) {
  const admin = await requireAdmin();
  const id = parseInt(str(formData, "id"), 10);
  const [t] = await db.select().from(schema.titles).where(eq(schema.titles.id, id)).limit(1);
  if (!t) go(`${ADMIN_PATH}/katalog`, { err: "Judul tidak ditemukan." });
  const [{ n }] = await db.select({ n: count() }).from(schema.episodes).where(eq(schema.episodes.titleId, id));
  await db.transaction(async (tx) => {
    // Sesi putar tidak ikut terhapus otomatis (tanpa cascade pada titleId), jadi dihapus lebih dulu.
    await tx.delete(schema.playSessions).where(eq(schema.playSessions.titleId, id));
    await tx.delete(schema.titles).where(eq(schema.titles.id, id));
  });
  if (t.posterPath && POSTER_FILE.test(t.posterPath)) await unlink(path.join(posterDir(), t.posterPath)).catch(() => {});
  await audit(admin.id, `Menghapus judul ${t.title} (${t.year}, ${t.category}${t.type === "series" ? `, ${n} episode` : ""})`, "title", id,
    { title: t.title, year: t.year, category: t.category, status: t.status }, null);
  refresh();
  go(`${ADMIN_PATH}/katalog`, { ok: `Judul "${t.title}" dihapus.` });
}

/** Hapus satu episode (dan URL videonya). Judul dan episode lain tidak berubah. */
export async function deleteEpisode(formData: FormData) {
  const admin = await requireAdmin();
  const id = parseInt(str(formData, "id"), 10), number = parseInt(str(formData, "number"), 10);
  const back = `${ADMIN_PATH}/katalog/${id}`;
  const [t] = await db.select().from(schema.titles).where(eq(schema.titles.id, id)).limit(1);
  if (!t) go(`${ADMIN_PATH}/katalog`, { err: "Judul tidak ditemukan." });
  if (t.type !== "series") go(back, { err: "Film tidak punya episode. Hapus filmnya dari bagian Hapus judul." });
  const e = schema.episodes;
  const gone = await db.delete(e).where(and(eq(e.titleId, id), eq(e.number, number))).returning({ id: e.id });
  if (!gone.length) go(back, { err: `Episode ${number} tidak ditemukan.` });
  await audit(admin.id, `Menghapus episode ${number} dari ${t.title}`, "title", id, { episode: number }, null);
  refresh();
  go(back, { ok: `Episode ${number} dihapus.` });
}

/* ---------- paket dan pengaturan ---------- */

export async function savePlans(formData: FormData) {
  const admin = await requireAdmin();
  const back = `${ADMIN_PATH}/paket`;
  const plans = await db.select().from(schema.plans);
  const minAmount = (await getProvider()) === "saweria" ? SAWERIA_MIN_AMOUNT : POKETO_MIN_AMOUNT;
  const changes: string[] = [];
  const next = plans.map((p) => {
    const price = parseInt(str(formData, `price_${p.id}`), 10);
    if (!(price >= 1000 && price <= 100_000_000)) go(back, { err: `Harga ${p.name} harus antara Rp 1.000 dan Rp 100.000.000.` });
    const nuRaw = str(formData, `nu_${p.id}`);
    const nu = nuRaw === "" ? null : parseInt(nuRaw, 10);
    if (nu !== null) {
      if (!(nu >= 1000 && nu < price)) go(back, { err: `Harga pengguna baru ${p.name} harus di antara Rp 1.000 dan lebih kecil dari harga normal.` });
      if (nu < minAmount) go(back, { err: `Harga pengguna baru ${p.name} di bawah batas minimal gateway (Rp ${minAmount.toLocaleString("id-ID")}).` });
    }
    const active = formData.get(`active_${p.id}`) === "on";
    const tag = str(formData, `tag_${p.id}`).slice(0, 24) || null;
    return { p, price, nu, active, tag };
  });
  if (!next.some((x) => x.active)) go(back, { err: "Minimal satu paket harus aktif." });
  for (const { p, price, nu, active, tag } of next) {
    if (price !== p.price) changes.push(`harga ${p.name}: ${p.price} menjadi ${price}`);
    if (nu !== p.newUserPrice) changes.push(`harga pengguna baru ${p.name}: ${p.newUserPrice ?? "tidak ada"} menjadi ${nu ?? "tidak ada"}`);
    if (active !== p.isActive) changes.push(`${p.name} ${active ? "diaktifkan" : "dinonaktifkan"}`);
    if (price !== p.price || nu !== p.newUserPrice || active !== p.isActive || tag !== p.tag) {
      await db.update(schema.plans).set({ price, newUserPrice: nu, isActive: active, tag }).where(eq(schema.plans.id, p.id));
    }
  }
  if (changes.length) await audit(admin.id, `Paket: ${changes.join("; ")}`, "plans");
  refresh();
  go(back, { ok: changes.length ? "Paket disimpan. Harga baru hanya berlaku untuk order berikutnya." : "Tidak ada perubahan." });
}

export async function saveQuota(formData: FormData) {
  const admin = await requireAdmin();
  const back = `${ADMIN_PATH}/pengaturan`;
  const fields: [SettingKey, string, number, number][] = [
    ["quota.guest_per_day", "Kuota tamu", 0, 50],
    ["quota.free_per_day", "Kuota akun gratis", 0, 50],
    ["quota.free_episodes_per_series", "Episode gratis per serial", 1, 100],
    ["quota.commit_seconds", "Ambang kuota terpakai", 30, 1800],
    ["token.ttl_minutes", "Masa berlaku token", 1, 1440],
  ];
  const vals: [SettingKey, number][] = [];
  for (const [k, label, min, max] of fields) {
    const v = parseInt(str(formData, k), 10);
    if (!(v >= min && v <= max)) go(back, { err: `${label} harus angka ${min} sampai ${max}.` });
    vals.push([k, v]);
  }
  const before = await db.select().from(schema.settings);
  const cur = new Map(before.map((r) => [r.key, r.value]));
  const changes: string[] = [];
  for (const [k, v] of vals) {
    const old = cur.get(k) ?? SETTING_DEFAULTS[k];
    if (old !== v) { changes.push(`${k}: ${old} menjadi ${v}`); await setSetting(k, v); }
  }
  if (changes.length) await audit(admin.id, `Pengaturan kuota: ${changes.join("; ")}`, "settings");
  refresh();
  go(back, { ok: changes.length ? "Pengaturan disimpan." : "Tidak ada perubahan." });
}

/* ---------- pengguna (PRD 10.2) ---------- */

async function targetUser(fd: FormData) {
  const id = parseInt(str(fd, "id"), 10);
  const [u] = Number.isInteger(id) ? await db.select().from(schema.users).where(eq(schema.users.id, id)).limit(1) : [];
  if (!u) go(`${ADMIN_PATH}/pengguna`, { err: "Pengguna tidak ditemukan." });
  return u;
}
const reasonOf = (fd: FormData, back: string) => {
  const r = str(fd, "reason").slice(0, 200);
  if (r.length < 3) go(back, { err: "Isi alasan (minimal 3 karakter). Alasan dicatat di log audit." });
  return r;
};

export async function grantUser(fd: FormData) {
  const admin = await requireAdmin();
  const u = await targetUser(fd);
  const back = `${ADMIN_PATH}/pengguna/${u.id}`;
  const reason = reasonOf(fd, back);
  const pick = str(fd, "plan");
  let days: number | null, label: string;
  if (pick === "custom") {
    days = parseInt(str(fd, "days"), 10);
    if (!(days >= 1 && days <= 3650)) go(back, { err: "Jumlah hari harus 1 sampai 3650." });
    label = `Premium ${days} hari (manual)`;
  } else {
    const [p] = await db.select().from(schema.plans).where(eq(schema.plans.id, parseInt(pick, 10) || 0)).limit(1);
    if (!p) go(back, { err: "Pilih paket." });
    days = p.isLifetime ? null : p.durationDays;
    if (days === undefined || (days !== null && !(days >= 1))) go(back, { err: "Durasi paket tidak valid." });
    label = p.name;
  }
  const r = await grantMembership({ userId: u.id, days, source: "manual", note: `${label}: ${reason}` });
  if ("error" in r) go(back, { err: r.error });
  await audit(admin.id, `Memberi ${label} ke ${u.email} (alasan: ${reason})`, "user", u.id, null, { endsAt: r.endsAt, lifetime: days === null });
  go(back, { ok: days === null ? `${label} diberikan.` : `${label} diberikan, berlaku sampai ${r.endsAt!.toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Jakarta" })} WIB.` });
}

/** Beri langganan gratis ke banyak pengguna sekaligus (satu email per baris). Hasil dirangkum per email. */
export async function grantFreeBulk(fd: FormData) {
  const admin = await requireAdmin();
  const back = `${ADMIN_PATH}/pengguna/gratis`;
  const emails = Array.from(new Set(str(fd, "emails").toLowerCase().split(/[\s,;]+/).filter(Boolean)));
  if (!emails.length) go(back, { err: "Isi minimal satu email." });
  if (emails.length > 100) go(back, { err: "Maksimal 100 email sekaligus." });
  const pick = str(fd, "dur");
  let days: number | null, label: string;
  if (pick === "lifetime") { days = null; label = "Premium Lifetime"; }
  else {
    days = pick === "custom" ? parseInt(str(fd, "days"), 10) : parseInt(pick, 10);
    if (!(days >= 1 && days <= 3650)) go(back, { err: "Jumlah hari harus 1 sampai 3650." });
    label = `Premium ${days} hari`;
  }
  const note = str(fd, "note").slice(0, 150) || "Langganan gratis dari admin";
  const done: string[] = [], failed: string[] = [];
  for (const email of emails) {
    const [u] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
    if (!u) { failed.push(`${email} (tidak terdaftar)`); continue; }
    const r = await grantMembership({ userId: u.id, days, source: "manual", note: `Gratis, ${label}: ${note}` });
    if ("error" in r) { failed.push(`${email} (${r.error})`); continue; }
    done.push(email);
    await audit(admin.id, `Memberi ${label} gratis ke ${u.email} (${note})`, "user", u.id, null, { endsAt: r.endsAt, lifetime: days === null });
    await sendPushToUser(u.id, { title: "Kamu mendapat Premium gratis", body: `${label} sudah aktif di akunmu. Selamat menonton!`, url: "/akun", tag: "premium-gratis" }).catch(() => {});
  }
  if (done.length) refresh();
  const msg = `${done.length} akun mendapat ${label}.`;
  const bad = failed.length ? ` Gagal ${failed.length}: ${failed.join("; ")}`.slice(0, 600) : "";
  go(back, failed.length && !done.length ? { err: `Tidak ada yang berhasil.${bad}` } : { ok: msg + bad });
}

export async function revokeUser(fd: FormData) {
  const admin = await requireAdmin();
  const u = await targetUser(fd);
  const back = `${ADMIN_PATH}/pengguna/${u.id}`;
  const reason = reasonOf(fd, back);
  const n = await revokeMembership(u.id);
  if (!n) go(back, { err: "Pengguna ini tidak punya membership aktif." });
  await audit(admin.id, `Mencabut membership ${u.email} (alasan: ${reason})`, "user", u.id);
  go(back, { ok: "Membership dicabut. Pengguna kembali ke kuota akun gratis." });
}

export async function toggleBan(fd: FormData) {
  const admin = await requireAdmin();
  const u = await targetUser(fd);
  const back = `${ADMIN_PATH}/pengguna/${u.id}`;
  if (u.role === "admin") go(back, { err: "Akun admin tidak dapat diblokir dari sini." });
  if (u.isBanned) {
    await db.update(schema.users).set({ isBanned: false }).where(eq(schema.users.id, u.id));
    await audit(admin.id, `Membuka blokir ${u.email}`, "user", u.id);
    go(back, { ok: "Blokir dibuka. Pengguna dapat masuk lagi." });
  }
  const reason = reasonOf(fd, back);
  await db.update(schema.users).set({ isBanned: true }).where(eq(schema.users.id, u.id));
  // Keluarkan dari semua perangkat dan hentikan pemutaran yang sedang berjalan.
  await db.delete(schema.userSessions).where(eq(schema.userSessions.userId, u.id));
  await db.update(schema.playSessions).set({ revokedAt: new Date() }).where(and(eq(schema.playSessions.userId, u.id), isNull(schema.playSessions.revokedAt)));
  await audit(admin.id, `Memblokir ${u.email} (alasan: ${reason})`, "user", u.id);
  go(back, { ok: "Akun diblokir, semua sesi dan pemutaran dihentikan." });
}

export async function sendUserReset(fd: FormData) {
  const admin = await requireAdmin();
  const u = await targetUser(fd);
  const back = `${ADMIN_PATH}/pengguna/${u.id}`;
  if (u.isBanned) go(back, { err: "Akun diblokir. Buka blokir dulu." });
  let kind: "reset" | "google";
  try {
    kind = await sendResetLink(u, await clientIp(), true);
  } catch (e) {
    console.error("Gagal mengirim email reset dari admin", e);
    go(back, { err: "Email gagal dikirim. Periksa pengaturan SMTP." });
  }
  await audit(admin.id, `Mengirim ${kind === "reset" ? "tautan reset password" : "petunjuk masuk Google"} ke ${u.email}`, "user", u.id);
  go(back, { ok: kind === "reset" ? `Tautan reset password dikirim ke ${u.email}.` : `Akun ini memakai Google; petunjuk masuk lewat Google dikirim ke ${u.email}.` });
}

/* ---------- poster ---------- */

/** Simpan URL poster lalu unduh sekarang (admin langsung melihat hasilnya). */
export async function savePoster(formData: FormData) {
  const admin = await requireAdmin();
  const id = parseInt(str(formData, "id"), 10);
  const back = `${ADMIN_PATH}/katalog/${id}`;
  const [t] = await db.select().from(schema.titles).where(eq(schema.titles.id, id)).limit(1);
  if (!t) go(`${ADMIN_PATH}/katalog`, { err: "Judul tidak ditemukan." });
  const url = str(formData, "posterUrl");
  if (!/^https?:\/\/\S+$/i.test(url) || url.length > 2000) go(back, { err: "URL poster harus diawali http:// atau https://." });
  await db.update(schema.titles).set({ posterSourceUrl: url, posterCheckedAt: null, posterError: null }).where(eq(schema.titles.id, id));
  const r = await processTitlePoster(id);
  await audit(admin.id, `Mengubah poster ${t.title}${r.ok ? "" : ` (gagal: ${r.error})`}`, "title", id, { poster: t.posterSourceUrl }, { poster: url });
  refresh();
  go(back, r.ok ? { ok: "Poster diunduh dan disimpan." } : { err: `Poster gagal diunduh: ${r.error}` });
}

/** Antrekan ulang semua poster yang gagal, lalu jalankan antrean di latar belakang. */
export async function retryPosters() {
  const admin = await requireAdmin();
  const rows = await db.update(schema.titles).set({ posterCheckedAt: null, posterError: null })
    .where(and(isNotNull(schema.titles.posterSourceUrl), isNotNull(schema.titles.posterError))).returning({ id: schema.titles.id });
  void runPosterQueue();
  await audit(admin.id, `Mengulang unduh ${rows.length} poster yang gagal`, "title");
  go(`${ADMIN_PATH}/katalog`, { ok: rows.length ? `${rows.length} poster diantrekan ulang. Muat ulang halaman ini sebentar lagi.` : "Tidak ada poster yang gagal." });
}

/* ---------- SEO ---------- */

export async function saveSeo(formData: FormData) {
  const admin = await requireAdmin();
  const back = `${ADMIN_PATH}/seo`;
  const ga4 = str(formData, "ga4").toUpperCase();
  if (ga4 && !GA4_RE.test(ga4)) go(back, { err: "Measurement ID Google Analytics harus berformat G-XXXXXXXXXX." });
  const google = verificationCode(str(formData, "google")), bing = verificationCode(str(formData, "bing"));
  if (google && !VERIFY_RE.test(google)) go(back, { err: "Kode verifikasi Google tidak valid. Tempel tag meta dari Search Console atau isi atribut content-nya." });
  if (bing && !VERIFY_RE.test(bing)) go(back, { err: "Kode verifikasi Bing tidak valid." });
  const text = (k: string, max: number, label: string) => {
    const v = str(formData, k).replace(/\s+/g, " ").trim().slice(0, max);
    if (!v) go(back, { err: `${label} tidak boleh kosong.` });
    return v;
  };
  const vals: [SeoKey, string, string][] = [
    ["seo.ga4_id", ga4, "Google Analytics"],
    ["seo.google_verification", google, "verifikasi Google"],
    ["seo.bing_verification", bing, "verifikasi Bing"],
    ["seo.home_title", text("home_title", 70, "Judul beranda"), "judul beranda"],
    ["seo.home_description", text("home_description", 300, "Deskripsi beranda"), "deskripsi beranda"],
    ["seo.title_pattern", text("title_pattern", 70, "Pola judul artikel"), "pola judul artikel"],
    ["seo.desc_pattern", text("desc_pattern", 300, "Deskripsi artikel"), "deskripsi artikel"],
  ];
  if (!vals[5][1].includes("{judul}")) go(back, { err: "Pola judul artikel harus memuat {judul}." });
  const old = await getSeo();
  const changed = vals.filter(([k, v]) => old[k] !== v);
  for (const [k, v] of changed) await setSeo(k, v);
  if (changed.length) await audit(admin.id, `SEO: mengubah ${changed.map(([, , l]) => l).join(", ")}`, "settings");
  refresh();
  go(back, { ok: changed.length ? "Pengaturan SEO disimpan." : "Tidak ada perubahan." });
}

/* ---------- pembayaran ---------- */

const payBack = `${ADMIN_PATH}/pembayaran`;
function modeOf(f: FormData): Mode {
  const m = str(f, "mode");
  if (m !== "sandbox" && m !== "production") go(payBack, { err: "Mode tidak dikenal." });
  return m;
}

export async function savePaymentMode(formData: FormData) {
  const admin = await requireAdmin();
  const mode = modeOf(formData);
  const cur = await getPaymentMode();
  if (cur === mode) go(payBack, { ok: "Tidak ada perubahan." });
  const problem = problemOf(mode, await loadCreds());
  if (problem) go(payBack, { err: `Belum bisa beralih ke ${mode}: ${problem}` });
  if (mode === "production" && formData.get("confirm") !== "1") go(payBack, { err: "Centang konfirmasi dulu: production memproses uang asli." });
  await setPaymentMode(mode);
  await audit(admin.id, `Mode pembayaran: ${cur} menjadi ${mode}`, "settings");
  refresh();
  go(payBack, { ok: mode === "production" ? "Mode Production aktif. Pembayaran sekarang memakai uang asli." : "Mode Sandbox aktif. Pembayaran hanya simulasi." });
}

/** Isi kolom kosong = pertahankan nilai lama. Nilai tidak pernah ditulis ke log audit. */
export async function savePaymentKeys(formData: FormData) {
  const admin = await requireAdmin();
  const mode = modeOf(formData);
  const apiKey = str(formData, "apiKey"), secret = str(formData, "webhookSecret");
  if (apiKey && !apiKey.startsWith(apiKeyPrefix(mode))) go(payBack, { err: `Kunci API ${mode} harus diawali ${apiKeyPrefix(mode)}.` });
  if (secret && !secret.startsWith(WEBHOOK_PREFIX)) go(payBack, { err: `Signing secret harus diawali ${WEBHOOK_PREFIX}.` });
  if (apiKey.length > 300 || secret.length > 300 || /\s/.test(apiKey + secret)) go(payBack, { err: "Nilai tidak valid (tanpa spasi, maksimal 300 karakter)." });
  const done: string[] = [];
  if (apiKey) { await saveCred(mode, "apiKey", apiKey); done.push("kunci API"); }
  if (secret) { await saveCred(mode, "webhookSecret", secret); done.push("signing secret"); }
  if (formData.get("clearApiKey") === "1") { await saveCred(mode, "apiKey", null); done.push("kunci API dihapus"); }
  if (formData.get("clearSecret") === "1") { await saveCred(mode, "webhookSecret", null); done.push("signing secret dihapus"); }
  if (!done.length) go(payBack, { ok: "Tidak ada perubahan." });
  // Mode aktif tidak boleh kehilangan kunci diam-diam.
  if (mode === (await getPaymentMode()) && problemOf(mode, await loadCreds())) {
    await setPaymentMode("sandbox");
    done.push("mode dikembalikan ke Sandbox karena kunci tidak lengkap");
  }
  await audit(admin.id, `Kunci pembayaran ${mode}: ${done.join(", ")}`, "settings");
  go(payBack, { ok: `Tersimpan: ${done.join(", ")}.` });
}

export async function testPaymentKey(formData: FormData) {
  await requireAdmin();
  const mode = modeOf(formData);
  const problem = problemOf(mode, await loadCreds());
  if (problem) go(payBack, { err: problem });
  try { await pingKey(await credOf(mode)); } catch (e) {
    go(payBack, { err: `Kunci ${mode} ditolak Poketo: ${(e instanceof Error ? e.message : "gagal terhubung").replace(/\.+$/, "")}.` });
  }
  go(payBack, { ok: `Kunci ${mode} valid dan terhubung ke Poketo.` });
}

/* Saweria (QRIS). Username publik; stream key terenkripsi dan hanya dipakai memverifikasi webhook. */
export async function saveSaweria(formData: FormData) {
  const admin = await requireAdmin();
  const username = str(formData, "username"), key = str(formData, "streamKey");
  if (username && !validUsername(username)) go(payBack, { err: "Username Saweria tidak valid (huruf, angka, titik, garis bawah, strip)." });
  if (key.length > 300 || /\s/.test(key)) go(payBack, { err: "Stream key tidak valid (tanpa spasi, maksimal 300 karakter)." });
  const done: string[] = [];
  if (username) { await saveSaweriaUsername(username); done.push("username"); }
  if (key) { await saveSaweriaStreamKey(key); done.push("stream key"); }
  if (formData.get("clearStreamKey") === "1") { await saveSaweriaStreamKey(null); done.push("stream key dihapus"); }
  if (!done.length) go(payBack, { ok: "Tidak ada perubahan." });
  await audit(admin.id, `Pengaturan Saweria: ${done.join(", ")}`, "settings");
  go(payBack, { ok: `Tersimpan: ${done.join(", ")}.` });
}

export async function testSaweria() {
  await requireAdmin();
  const { username, streamKey } = await loadSaweria();
  // Saweria menolak IP server ini (luar Indonesia), jadi pengujian ke Saweria tidak bisa dari server: QRIS dibuat browser pembeli lewat Worker.
  if (!username) go(payBack, { err: "Username Saweria belum diisi." });
  if (!workerCfg()) go(payBack, { err: "Worker QRIS belum dikonfigurasi (QRIS_WORKER_URL dan QRIS_WORKER_SECRET di .env server)." });
  if (!streamKey) go(payBack, { err: "Stream key belum diisi: tanpa webhook Saweria, pembayaran tidak akan terdeteksi lunas." });
  go(payBack, { ok: `Konfigurasi lengkap untuk ${username}. QRIS dibuat di browser pembeli, pelunasan lewat webhook. Uji penuh dengan satu pembelian paket termurah.` });
}

export async function saveProvider(formData: FormData) {
  const admin = await requireAdmin();
  const p = str(formData, "provider");
  if (p !== "poketo" && p !== "saweria") go(payBack, { err: "Gateway tidak dikenal." });
  const provider: Provider = p;
  if (provider === (await getProvider())) go(payBack, { ok: "Tidak ada perubahan." });
  if (provider === "saweria" && !(await loadSaweria()).username) go(payBack, { err: "Isi username Saweria dulu." });
  if (provider === "poketo") { const pr = problemOf(await getPaymentMode(), await loadCreds()); if (pr) go(payBack, { err: `Belum bisa beralih ke Poketo: ${pr}` }); }
  await setProvider(provider);
  await audit(admin.id, `Gateway pembayaran aktif: ${provider}`, "settings");
  refresh();
  go(payBack, { ok: `Gateway aktif sekarang ${provider === "saweria" ? "Saweria (QRIS)" : "Poketo"}.` });
}

/* ---------- popup promo ---------- */

const POPUP_MAX = 3 * 1024 * 1024;

export async function savePopup(formData: FormData) {
  const admin = await requireAdmin();
  const back = `${ADMIN_PATH}/popup`;
  const cur = await getPopup();
  const link = parsePopupLink(str(formData, "link"));
  if (link === null) go(back, { err: "URL tujuan harus diawali / (halaman situs ini) atau https://." });
  const hours = parseInt(str(formData, "hours"), 10);
  if (!(hours >= 1 && hours <= 720)) go(back, { err: "Jeda tampil harus 1 sampai 720 jam." });
  const next: PopupConfig = {
    enabled: formData.get("enabled") === "on",
    image: cur.image,
    alt: str(formData, "alt").replace(/\s+/g, " ").slice(0, 200),
    link,
    audience: str(formData, "audience") === "all" ? "all" : "new",
    hours,
  };

  const file = formData.get("image");
  let newName: string | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > POPUP_MAX) go(back, { err: "Gambar lebih dari 3 MB. Perkecil dulu." });
    const out = await sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 40_000_000, failOn: "error" })
      .rotate().resize({ width: 1080, withoutEnlargement: true }).webp({ quality: 85 }).toBuffer()
      .catch(() => null);
    if (!out) go(back, { err: "Berkas bukan gambar yang valid (JPG, PNG, atau WebP)." });
    newName = `popup-${createHash("sha256").update(out).digest("hex").slice(0, 12)}.webp`;
    const dir = posterDir();
    await mkdir(dir, { recursive: true });
    const tmp = path.join(dir, `.${newName}.tmp`);
    await writeFile(tmp, out);
    await rename(tmp, path.join(dir, newName));
    next.image = `/poster/${newName}`;
  } else if (formData.get("remove_image") === "on") {
    next.image = "";
  }
  if (next.enabled && !next.image) go(back, { err: "Unggah gambar dulu sebelum mengaktifkan popup." });

  await savePopupConfig(next);
  // Hapus unggahan lama yang tidak dipakai lagi (gambar statis bawaan tidak disentuh).
  const old = POPUP_URL.exec(cur.image)?.[1];
  if (old && next.image !== cur.image) await unlink(path.join(posterDir(), old)).catch(() => {});

  const changes: string[] = [];
  if (next.enabled !== cur.enabled) changes.push(next.enabled ? "diaktifkan" : "dinonaktifkan");
  if (next.image !== cur.image) changes.push(newName ? `gambar diganti (${newName})` : "gambar dihapus");
  if (next.link !== cur.link) changes.push(`tujuan: ${cur.link || "-"} menjadi ${next.link || "-"}`);
  if (next.audience !== cur.audience) changes.push(`tampil untuk: ${next.audience}`);
  if (next.hours !== cur.hours) changes.push(`jeda: ${cur.hours} jam menjadi ${next.hours} jam`);
  if (next.alt !== cur.alt) changes.push("teks alternatif diubah");
  if (changes.length) await audit(admin.id, `Popup promo: ${changes.join("; ")}`, "settings");
  refresh();
  go(back, { ok: changes.length ? "Popup disimpan." : "Tidak ada perubahan." });
}
