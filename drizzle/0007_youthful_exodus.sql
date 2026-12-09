ALTER TABLE "plans" DROP COLUMN "discount_pct";--> statement-breakpoint
-- Harga berbasis harga harian dibatalkan (6 Des 2026): kembali ke harga manual, Lifetime Rp 249.000.
UPDATE "plans" SET "price" = 249000 WHERE "code" = 'lifetime' AND "price" = 256000;--> statement-breakpoint
DELETE FROM "settings" WHERE "key" IN ('pricing.daily', 'pricing.lifetime_days');
