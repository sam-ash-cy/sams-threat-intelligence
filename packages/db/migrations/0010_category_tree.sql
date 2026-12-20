CREATE TABLE "category_parents" (
	"child_id" integer NOT NULL,
	"parent_id" integer NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "category_parents_child_id_parent_id_pk" PRIMARY KEY("child_id","parent_id"),
	CONSTRAINT "category_parents_not_self_check" CHECK (child_id <> parent_id)
);
--> statement-breakpoint
CREATE TABLE "category_related" (
	"category_id" integer NOT NULL,
	"related_id" integer NOT NULL,
	CONSTRAINT "category_related_category_id_related_id_pk" PRIMARY KEY("category_id","related_id"),
	CONSTRAINT "category_related_not_self_check" CHECK (category_id <> related_id)
);
--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "kind" text DEFAULT 'products' NOT NULL;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "icon" text;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "seo_title" text;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "seo_description" text;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "featured" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "section" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "filter" jsonb;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "links" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "category_parents" ADD CONSTRAINT "category_parents_child_id_categories_id_fk" FOREIGN KEY ("child_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category_parents" ADD CONSTRAINT "category_parents_parent_id_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category_related" ADD CONSTRAINT "category_related_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category_related" ADD CONSTRAINT "category_related_related_id_categories_id_fk" FOREIGN KEY ("related_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "category_parents_parent_idx" ON "category_parents" USING btree ("parent_id");--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_kind_check" CHECK (kind IN ('products', 'advisory-filter', 'feed', 'directory'));--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_watch_all_kind_check" CHECK (kind = 'products' OR watch_all = '{}');--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_filter_kind_check" CHECK (kind = 'advisory-filter' OR filter IS NULL);