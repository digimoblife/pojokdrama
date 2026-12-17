import {
  pgTable, pgEnum, serial, integer, text, boolean, timestamp, date, jsonb,
  uniqueIndex, index, bigint,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/* Skema M0. Situs tunggal: tidak ada site_id (lihat PRD bagian 8).
   Tabel analitik dan keamanan (analytics_*, security_*, rate_limit_rules, blocklist)
   ditambahkan di M2 dan M4 sesuai rencana rilis. */

export const CATEGORIES = [
  "Drama Korea", "Drama China", "Drama Jepang", "Drama Thailand",
  "Film Korea", "Film China", "Film Jepang", "Film Thailand",
  "Variety Show", "Running Man", "18+", "Lainnya",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const categoryEnum = pgEnum("category", CATEGORIES);
export const titleTypeEnum = pgEnum("title_type", ["film", "series"]);
export const titleStatusEnum = pgEnum("title_status", ["draft", "published", "hidden"]);
export const seriesStateEnum = pgEnum("series_state", ["ongoing", "complete"]);
export const qualityEnum = pgEnum("quality", ["480", "720"]);
export const roleEnum = pgEnum("user_role", ["user", "admin"]);
export const orderStatusEnum = pgEnum("order_status", ["pending", "paid", "expired", "failed", "refunded"]);
export const quotaStateEnum = pgEnum("quota_state", ["reserved", "committed", "released"]);
export const memberSourceEnum = pgEnum("member_source", ["order", "manual"]);
export const ticketStatusEnum = pgEnum("ticket_status", ["new", "in_progress", "waiting_user", "resolved", "closed"]);
export const ticketKindEnum = pgEnum("ticket_kind", ["playback", "buffering", "audio_sub", "wrong_episode", "other"]);
export const ticketAuthorEnum = pgEnum("ticket_author", ["user", "admin", "note"]);
export const subjectTypeEnum = pgEnum("subject_type", ["user", "guest"]);

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  passwordHash: text("password_hash"),
  googleId: text("google_id"),
  role: roleEnum("role").notNull().default("user"),
  isBanned: boolean("is_banned").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("users_email_uq").on(t.email), uniqueIndex("users_google_uq").on(t.googleId)]);

export type TitleSchedule = { timezone: string; days: string[]; time: string | null; next_episode_at: string | null; /** Jam berbeda per hari, mis. Sabtu 23.00 dan Minggu 22.00. Bila ada, dipakai menggantikan days+time. */ entries?: { day: string; time: string | null }[] };

export const titles = pgTable("titles", {
  id: serial("id").primaryKey(),
  type: titleTypeEnum("type").notNull(),
  category: categoryEnum("category").notNull(),
  slug: text("slug").notNull(),
  title: text("title").notNull(),
  year: integer("year").notNull(),
  director: text("director"),
  cast: jsonb("cast").$type<string[]>().notNull().default([]),
  overview: text("overview"),
  /** Sinopsis asli dari berkas impor, disimpan saat sinopsis ditulis ulang (overview) agar tidak hilang. */
  overviewSource: text("overview_source"),
  /** Waktu sinopsis ditulis ulang atau diedit admin. Bila terisi, impor tidak menimpa overview. */
  overviewEditedAt: timestamp("overview_edited_at", { withTimezone: true }),
  posterPath: text("poster_path"),
  /** URL poster dari berkas impor. Diunduh dan diubah ke WebP oleh lib/posters.ts; posterPath terisi setelahnya. */
  posterSourceUrl: text("poster_source_url"),
  /** Pesan gagal unduh poster terakhir (null = belum dicoba atau berhasil). */
  posterError: text("poster_error"),
  /** Waktu terakhir poster dicoba diunduh; null = antre. */
  posterCheckedAt: timestamp("poster_checked_at", { withTimezone: true }),
  /** Hue 0-359 untuk poster pengganti bila belum ada gambar (hanya tampilan). */
  posterHue: integer("poster_hue"),
  /** Tanggal rilis dari berkas impor (YYYY-MM-DD). Urutan Baru Tayang memakai ini, lalu published_at. */
  releaseDate: date("release_date", { mode: "string" }),
  runtimeMinutes: integer("runtime_minutes"),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  country: text("country"),
  seriesState: seriesStateEnum("series_state"),
  totalEpisodes: integer("total_episodes"),
  /** Jadwal tayang dari sumber: {timezone, days[], time, next_episode_at}. Null bila tidak diketahui (tidak pernah ditebak). */
  schedule: jsonb("schedule").$type<TitleSchedule>(),
  /** Alasan judul dari API sinkronisasi ditahan sebagai draft. Null = tidak sedang dikarantina. */
  quarantineReason: text("quarantine_reason"),
  /** Naik 1 setiap judul diubah lewat API sinkronisasi (untuk deteksi perubahan oleh klien). */
  version: integer("version").notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  status: titleStatusEnum("status").notNull().default("draft"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("titles_slug_uq").on(t.slug),
  // kunci idempotensi impor (PRD 6.2)
  uniqueIndex("titles_import_key_uq").on(t.title, t.year, t.category),
  index("titles_status_published_idx").on(t.status, t.publishedAt),
  index("titles_category_idx").on(t.category),
]);

/** Slug lama yang dialihkan permanen (308) ke judul lain, misalnya setelah judul ganda digabung.
    Halaman /series/{slug} dan /film/{slug} memeriksa tabel ini hanya bila slug tidak ditemukan. */
export const titleRedirects = pgTable("title_redirects", {
  slug: text("slug").primaryKey(),
  titleId: integer("title_id").notNull().references(() => titles.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("title_redirects_title_idx").on(t.titleId)]);

export const episodes = pgTable("episodes", {
  id: serial("id").primaryKey(),
  titleId: integer("title_id").notNull().references(() => titles.id, { onDelete: "cascade" }),
  number: integer("number").notNull(),
  /** Nama tampilan bila bukan angka biasa, mis. "1-1" atau "1 full". Null: tampilkan nomornya. number tetap dipakai untuk urutan dan batas gratis. */
  label: text("label"),
  /** ok = video tersedia dan dihitung tayang. Lainnya baris internal tanpa video (tidak tampil, tidak dihitung tayang). */
  status: text("status").$type<EpisodeStatus>().notNull().default("ok"),
  freeAt: timestamp("free_at", { withTimezone: true }),
  releasedAt: timestamp("released_at", { withTimezone: true }),
  runtimeMinutes: integer("runtime_minutes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("episodes_title_number_uq").on(t.titleId, t.number),
  // Identitas episode untuk API: label (atau nomor bila label kosong) unik per judul.
  uniqueIndex("episodes_title_label_uq").on(t.titleId, sql`coalesce(${t.label}, ${t.number}::text)`),
]);

export const EPISODE_STATUSES = ["ok", "premium", "guest_limited", "waiting_release", "missing"] as const;
export type EpisodeStatus = (typeof EPISODE_STATUSES)[number];

/** URL origin tidak pernah dikembalikan oleh API publik (PRD 5.3). Film: titleId terisi. Episode: episodeId terisi. */
export const mediaSources = pgTable("media_sources", {
  id: serial("id").primaryKey(),
  titleId: integer("title_id").references(() => titles.id, { onDelete: "cascade" }),
  episodeId: integer("episode_id").references(() => episodes.id, { onDelete: "cascade" }),
  quality: qualityEnum("quality").notNull(),
  originUrl: text("origin_url").notNull(),
  checkStatus: text("check_status"),
  checkedAt: timestamp("checked_at", { withTimezone: true }),
}, (t) => [
  uniqueIndex("media_title_q_uq").on(t.titleId, t.quality),
  uniqueIndex("media_episode_q_uq").on(t.episodeId, t.quality),
]);

export const plans = pgTable("plans", {
  id: serial("id").primaryKey(),
  code: text("code").notNull(), // d1 | d7 | d30 | d90 | lifetime
  name: text("name").notNull(),
  durationDays: integer("duration_days"),
  isLifetime: boolean("is_lifetime").notNull().default(false),
  price: integer("price").notNull(),
  /** Harga untuk pembelian berbayar pertama. Kosong = paket ini tidak punya harga pengguna baru. */
  newUserPrice: integer("new_user_price"),
  tag: text("tag"),
  sort: integer("sort").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
}, (t) => [uniqueIndex("plans_code_uq").on(t.code)]);

export const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  invoiceNo: text("invoice_no").notNull(),
  userId: integer("user_id").notNull().references(() => users.id),
  planId: integer("plan_id").notNull().references(() => plans.id),
  amount: integer("amount").notNull(),
  /** `new_user` bila amount memakai harga pengguna baru; `list_price` = harga normal paket saat order dibuat. */
  priceKind: text("price_kind").notNull().default("normal"),
  listPrice: integer("list_price"),
  method: text("method"),
  status: orderStatusEnum("status").notNull().default("pending"),
  gatewayRef: text("gateway_ref"),
  /** Halaman bayar di gateway; dipakai untuk melanjutkan order yang masih pending. */
  paymentUrl: text("payment_url"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  paidAt: timestamp("paid_at", { withTimezone: true }),
}, (t) => [uniqueIndex("orders_invoice_uq").on(t.invoiceNo), index("orders_user_idx").on(t.userId)]);

/** Payload webhook mentah untuk audit (PRD 4.3). `eventId` unik: webhook ganda tidak diproses dua kali. */
export const webhookLogs = pgTable("webhook_logs", {
  id: serial("id").primaryKey(),
  gateway: text("gateway").notNull(),
  eventId: text("event_id").notNull(),
  type: text("type"),
  payload: text("payload").notNull(),
  signatureOk: boolean("signature_ok").notNull(),
  result: text("result"),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
}, (t) => [uniqueIndex("webhook_logs_event_uq").on(t.gateway, t.eventId)]);

export const memberships = pgTable("memberships", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id),
  orderId: integer("order_id").references(() => orders.id),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  isLifetime: boolean("is_lifetime").notNull().default(false),
  source: memberSourceEnum("source").notNull().default("order"),
  note: text("note"),
}, (t) => [index("memberships_user_idx").on(t.userId)]);

export const playSessions = pgTable("play_sessions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id),
  guestId: text("guest_id"),
  titleId: integer("title_id").notNull().references(() => titles.id),
  episodeNumber: integer("episode_number"),
  quality: qualityEnum("quality").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  lastHeartbeatAt: timestamp("last_heartbeat_at", { withTimezone: true }),
  watchedSeconds: integer("watched_seconds").notNull().default(0),
  quotaState: quotaStateEnum("quota_state").notNull().default("reserved"),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  sourceId: integer("source_id").references(() => mediaSources.id, { onDelete: "cascade" }),
  mediaKey: text("media_key"),
  day: date("day"), // tanggal WIB saat mulai (PRD 3.4)
  ipHash: text("ip_hash"),
}, (t) => [index("play_sessions_user_idx").on(t.userId), index("play_sessions_guest_idx").on(t.guestId), index("play_sessions_ip_day_idx").on(t.ipHash, t.day)]);

export const dailyQuota = pgTable("daily_quota", {
  id: serial("id").primaryKey(),
  subjectType: subjectTypeEnum("subject_type").notNull(),
  subjectId: text("subject_id").notNull(),
  day: date("day").notNull(), // tanggal WIB
  mediaKey: text("media_key").notNull(), // "{titleId}:{episode|0}"
  state: quotaStateEnum("state").notNull().default("reserved"),
}, (t) => [uniqueIndex("daily_quota_uq").on(t.subjectType, t.subjectId, t.day, t.mediaKey)]);

export const favorites = pgTable("favorites", {
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  titleId: integer("title_id").notNull().references(() => titles.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("favorites_uq").on(t.userId, t.titleId)]);

export const watchHistory = pgTable("watch_history", {
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  titleId: integer("title_id").notNull().references(() => titles.id, { onDelete: "cascade" }),
  episodeNumber: integer("episode_number").notNull().default(0),
  positionSeconds: integer("position_seconds").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("watch_history_uq").on(t.userId, t.titleId)]);

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

export const auditLogs = pgTable("audit_logs", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  adminId: integer("admin_id").references(() => users.id),
  action: text("action").notNull(),
  entity: text("entity"),
  entityId: text("entity_id"),
  before: jsonb("before"),
  after: jsonb("after"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
});

export const importJobs = pgTable("import_jobs", {
  id: serial("id").primaryKey(),
  adminId: integer("admin_id").references(() => users.id),
  fileName: text("file_name"),
  format: text("format"), // csv | json
  status: text("status").notNull().default("preview"), // preview | done | failed
  rowsRead: integer("rows_read").notNull().default(0),
  titlesCount: integer("titles_count").notNull().default(0),
  rejectedCount: integer("rejected_count").notNull().default(0),
  report: jsonb("report"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Sesi admin terpisah dari akun pengguna situs (PRD 10.1). Yang disimpan hanya hash token. */
export const adminSessions = pgTable("admin_sessions", {
  id: serial("id").primaryKey(),
  tokenHash: text("token_hash").notNull(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  ip: text("ip"),
}, (t) => [uniqueIndex("admin_sessions_token_uq").on(t.tokenHash)]);

/** Sesi login pengguna situs (PRD 9.1). Yang disimpan hanya hash token. */
export const userSessions = pgTable("user_sessions", {
  id: serial("id").primaryKey(),
  tokenHash: text("token_hash").notNull(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  ip: text("ip"),
}, (t) => [uniqueIndex("user_sessions_token_uq").on(t.tokenHash), index("user_sessions_user_idx").on(t.userId)]);

/** Tautan reset password sekali pakai (PRD 9.1). Yang disimpan hanya hash token. */
export const passwordResets = pgTable("password_resets", {
  id: serial("id").primaryKey(),
  tokenHash: text("token_hash").notNull(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  ip: text("ip"),
}, (t) => [uniqueIndex("password_resets_token_uq").on(t.tokenHash), index("password_resets_user_idx").on(t.userId)]);

/* Analitik first-party (PRD 10.3). Kejadian mentah disimpan 90 hari; agregat harian disimpan selamanya.
   Pengunjung diidentifikasi dengan hash harian (IP + User-Agent + garam yang berganti tiap hari), tanpa cookie. */
export const analyticsEvents = pgTable("analytics_events", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  type: text("type").notNull(),
  path: text("path"),
  titleId: integer("title_id"),
  category: text("category"),
  visitorHash: text("visitor_hash"),
  /** search | direct | social | other | internal */
  referrerGroup: text("referrer_group"),
  referrerHost: text("referrer_host"),
  keyword: text("keyword"),
  utm: jsonb("utm").$type<Record<string, string>>(),
  /** mobile | tablet | desktop */
  device: text("device"),
  isBot: boolean("is_bot").notNull().default(false),
  bot: text("bot"),
  /** Detik tonton (play_stop) atau nominal (purchase). */
  value: integer("value"),
}, (t) => [index("analytics_events_at_idx").on(t.at), index("analytics_events_type_at_idx").on(t.type, t.at)]);

export const analyticsDaily = pgTable("analytics_daily", {
  day: date("day").notNull(),
  metric: text("metric").notNull(),
  dimension: text("dimension").notNull().default(""),
  value: bigint("value", { mode: "number" }).notNull(),
}, (t) => [uniqueIndex("analytics_daily_uq").on(t.day, t.metric, t.dimension)]);

/** Aktivitas halaman per pengguna yang login (hanya akun, bukan tamu). Dihapus setelah 90 hari atau saat akun dihapus. */
export const userPageViews = pgTable("user_page_views", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  /** Id acak dari browser per tayangan halaman; dipakai agar lama buka bisa diperbarui. */
  viewId: text("view_id").notNull(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  path: text("path").notNull(),
  titleId: integer("title_id").references(() => titles.id, { onDelete: "set null" }),
  episode: integer("episode"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  /** Detik halaman terlihat di layar (tab aktif), dibatasi 30 menit. */
  seconds: integer("seconds").notNull().default(0),
  device: text("device"),
}, (t) => [uniqueIndex("user_page_views_view_uq").on(t.viewId), index("user_page_views_user_idx").on(t.userId, t.startedAt)]);

/** Tiket laporan masalah video. Hanya akun yang login yang bisa membuat; percakapan tidak real time. */
export const tickets = pgTable("tickets", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  titleId: integer("title_id").references(() => titles.id, { onDelete: "set null" }),
  /** Nama judul saat tiket dibuat, supaya tetap terbaca bila judulnya kemudian dihapus. */
  titleLabel: text("title_label"),
  episodeNumber: integer("episode_number"),
  kind: ticketKindEnum("kind").notNull(),
  status: ticketStatusEnum("status").notNull().default("new"),
  tech: jsonb("tech").$type<{ quality?: string; at?: number; device?: string }>().notNull().default({}),
  userUnread: boolean("user_unread").notNull().default(false),
  adminUnread: boolean("admin_unread").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastMessageAt: timestamp("last_message_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("tickets_user_idx").on(t.userId), index("tickets_status_idx").on(t.status), index("tickets_title_idx").on(t.titleId, t.episodeNumber)]);

export const ticketMessages = pgTable("ticket_messages", {
  id: serial("id").primaryKey(),
  ticketId: integer("ticket_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
  author: ticketAuthorEnum("author").notNull(),
  authorId: integer("author_id"),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("ticket_messages_ticket_idx").on(t.ticketId)]);

/** Langganan notifikasi push per perangkat (endpoint unik). Dihapus otomatis saat browser menolak (404/410). */
export const pushSubscriptions = pgTable("push_subscriptions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("push_endpoint_uq").on(t.endpoint), index("push_user_idx").on(t.userId)]);

/** Pemetaan judul katalog ke identitas di sumber (mis. drakorid + slug). Satu pasangan sumber+slug hanya milik satu judul. */
export const titleExternalIds = pgTable("title_external_ids", {
  id: serial("id").primaryKey(),
  titleId: integer("title_id").notNull().references(() => titles.id, { onDelete: "cascade" }),
  source: text("source").notNull(),
  sourceSlug: text("source_slug").notNull(),
  sourceUrl: text("source_url"),
  /** manual = ditautkan admin, auto_exact = cocok persis judul+tahun+kategori, created = dibuat oleh sinkronisasi. */
  linkedBy: text("linked_by").notNull().default("manual"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("title_external_source_uq").on(t.source, t.sourceSlug), index("title_external_title_idx").on(t.titleId)]);

/** Token integrasi (Muse). Hanya hash SHA-256 yang disimpan; token asli tampil sekali saat dibuat. */
export const apiTokens = pgTable("api_tokens", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull(),
  /** 8 karakter pertama, hanya untuk mengenali token di daftar admin. */
  prefix: text("prefix").notNull(),
  scopes: jsonb("scopes").$type<string[]>().notNull().default([]),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("api_tokens_hash_uq").on(t.tokenHash)]);

/** Satu baris per preview atau commit sinkronisasi: audit, idempotensi, dan bahan rollback (undo). */
export const syncRuns = pgTable("sync_runs", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(), // preview | commit
  /** running | ok | failed | shadow (keputusan dicatat tanpa menulis katalog) | rolled_back */
  status: text("status").notNull().default("running"),
  tokenId: integer("token_id").references(() => apiTokens.id),
  ip: text("ip"),
  source: text("source"),
  idempotencyKey: text("idempotency_key"),
  requestHash: text("request_hash"),
  /** Payload preview, dipakai commit lewat preview_id. Null untuk commit. */
  payload: jsonb("payload"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  mode: text("mode"),
  summary: jsonb("summary"),
  changes: jsonb("changes"),
  conflicts: jsonb("conflicts"),
  warnings: jsonb("warnings"),
  titleIds: jsonb("title_ids").$type<number[]>(),
  /** Langkah balik untuk rollback per sync run. */
  undo: jsonb("undo"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("sync_runs_idem_uq").on(t.idempotencyKey), index("sync_runs_created_idx").on(t.createdAt)]);
