-- Membalikkan migrasi 0017 (jalankan manual; urutan penting). Data token, pemetaan, dan riwayat sync hilang.
DROP INDEX IF EXISTS "episodes_title_label_uq";
DROP TABLE IF EXISTS "sync_runs";
DROP TABLE IF EXISTS "api_tokens";
DROP TABLE IF EXISTS "title_external_ids";
ALTER TABLE "episodes" DROP COLUMN IF EXISTS "status", DROP COLUMN IF EXISTS "free_at", DROP COLUMN IF EXISTS "released_at";
ALTER TABLE "titles" DROP COLUMN IF EXISTS "schedule", DROP COLUMN IF EXISTS "quarantine_reason", DROP COLUMN IF EXISTS "version", DROP COLUMN IF EXISTS "updated_at";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = (SELECT max(created_at) FROM drizzle.__drizzle_migrations);
