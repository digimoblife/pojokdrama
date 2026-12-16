ALTER TABLE "orders" ADD COLUMN "price_kind" text DEFAULT 'normal' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "list_price" integer;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "new_user_price" integer;