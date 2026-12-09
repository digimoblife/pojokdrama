CREATE TABLE "title_redirects" (
	"slug" text PRIMARY KEY NOT NULL,
	"title_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "title_redirects" ADD CONSTRAINT "title_redirects_title_id_titles_id_fk" FOREIGN KEY ("title_id") REFERENCES "public"."titles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "title_redirects_title_idx" ON "title_redirects" USING btree ("title_id");