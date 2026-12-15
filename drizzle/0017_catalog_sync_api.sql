CREATE TABLE "api_tokens" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"prefix" text NOT NULL,
	"scopes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"token_id" integer,
	"ip" text,
	"source" text,
	"idempotency_key" text,
	"request_hash" text,
	"payload" jsonb,
	"expires_at" timestamp with time zone,
	"mode" text,
	"summary" jsonb,
	"changes" jsonb,
	"conflicts" jsonb,
	"warnings" jsonb,
	"title_ids" jsonb,
	"undo" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "title_external_ids" (
	"id" serial PRIMARY KEY NOT NULL,
	"title_id" integer NOT NULL,
	"source" text NOT NULL,
	"source_slug" text NOT NULL,
	"source_url" text,
	"linked_by" text DEFAULT 'manual' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "episodes" ADD COLUMN "status" text DEFAULT 'ok' NOT NULL;--> statement-breakpoint
ALTER TABLE "episodes" ADD COLUMN "free_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "episodes" ADD COLUMN "released_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "schedule" jsonb;--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "quarantine_reason" text;--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "api_tokens" ADD CONSTRAINT "api_tokens_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD CONSTRAINT "sync_runs_token_id_api_tokens_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."api_tokens"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "title_external_ids" ADD CONSTRAINT "title_external_ids_title_id_titles_id_fk" FOREIGN KEY ("title_id") REFERENCES "public"."titles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "api_tokens_hash_uq" ON "api_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "sync_runs_idem_uq" ON "sync_runs" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "sync_runs_created_idx" ON "sync_runs" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "title_external_source_uq" ON "title_external_ids" USING btree ("source","source_slug");--> statement-breakpoint
CREATE INDEX "title_external_title_idx" ON "title_external_ids" USING btree ("title_id");--> statement-breakpoint
CREATE UNIQUE INDEX "episodes_title_label_uq" ON "episodes" USING btree ("title_id",coalesce("label", "number"::text));