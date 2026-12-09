ALTER TABLE "plans" ADD COLUMN "discount_pct" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Diskon awal yang disetujui pemilik (6 Des 2026), terhadap harga harian Rp 5.000. Harga lifetime: setara 365 hari, diskon 86%.
UPDATE "plans" SET "discount_pct" = CASE "code" WHEN 'd7' THEN 57 WHEN 'd30' THEN 74 WHEN 'd90' THEN 78 WHEN 'lifetime' THEN 86 ELSE 0 END;--> statement-breakpoint
UPDATE "plans" SET "price" = 256000 WHERE "code" = 'lifetime' AND "price" = 249000;
