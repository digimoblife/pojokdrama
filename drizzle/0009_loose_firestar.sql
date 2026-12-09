CREATE TABLE "analytics_daily" (
	"day" date NOT NULL,
	"metric" text NOT NULL,
	"dimension" text DEFAULT '' NOT NULL,
	"value" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "analytics_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "analytics_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"type" text NOT NULL,
	"path" text,
	"title_id" integer,
	"category" text,
	"visitor_hash" text,
	"referrer_group" text,
	"referrer_host" text,
	"keyword" text,
	"utm" jsonb,
	"device" text,
	"is_bot" boolean DEFAULT false NOT NULL,
	"bot" text,
	"value" integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX "analytics_daily_uq" ON "analytics_daily" USING btree ("day","metric","dimension");--> statement-breakpoint
CREATE INDEX "analytics_events_at_idx" ON "analytics_events" USING btree ("at");--> statement-breakpoint
CREATE INDEX "analytics_events_type_at_idx" ON "analytics_events" USING btree ("type","at");