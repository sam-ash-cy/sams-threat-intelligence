CREATE TABLE "category_feeds" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "category_feeds_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"category_id" integer NOT NULL,
	"url" text NOT NULL,
	"source_id" text NOT NULL,
	"publisher" text NOT NULL,
	"publisher_kind" text NOT NULL,
	"terms" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "category_feeds_publisher_kind_check" CHECK (publisher_kind IN ('official', 'vendor', 'project', 'research', 'outlet'))
);
--> statement-breakpoint
ALTER TABLE "bulletins" ALTER COLUMN "product_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "product_feeds" ADD COLUMN "publisher" text;--> statement-breakpoint
ALTER TABLE "product_feeds" ADD COLUMN "publisher_kind" text;--> statement-breakpoint
ALTER TABLE "product_feeds" ADD COLUMN "terms" jsonb;--> statement-breakpoint
ALTER TABLE "category_feeds" ADD CONSTRAINT "category_feeds_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "category_feeds_category_url_uq" ON "category_feeds" USING btree ("category_id","url");--> statement-breakpoint
CREATE INDEX "category_feeds_source_idx" ON "category_feeds" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "bulletins_source_published_idx" ON "bulletins" USING btree ("source_id","published_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "product_feeds" ADD CONSTRAINT "product_feeds_publisher_kind_check" CHECK (publisher_kind IS NULL OR publisher_kind IN ('official', 'vendor', 'project', 'research', 'outlet'));