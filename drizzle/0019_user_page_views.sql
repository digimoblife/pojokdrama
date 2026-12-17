CREATE TABLE "user_page_views" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "user_page_views_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"view_id" text NOT NULL,
	"user_id" integer NOT NULL,
	"path" text NOT NULL,
	"title_id" integer,
	"episode" integer,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"seconds" integer DEFAULT 0 NOT NULL,
	"device" text
);
--> statement-breakpoint
ALTER TABLE "user_page_views" ADD CONSTRAINT "user_page_views_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_page_views" ADD CONSTRAINT "user_page_views_title_id_titles_id_fk" FOREIGN KEY ("title_id") REFERENCES "public"."titles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "user_page_views_view_uq" ON "user_page_views" USING btree ("view_id");--> statement-breakpoint
CREATE INDEX "user_page_views_user_idx" ON "user_page_views" USING btree ("user_id","started_at");