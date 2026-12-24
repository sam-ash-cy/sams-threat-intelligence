CREATE TABLE "product_lifecycles" (
	"product_id" integer NOT NULL,
	"cycle" text NOT NULL,
	"released_on" date,
	"latest_version" text,
	"latest_on" date,
	"support_until" text,
	"eol" text,
	"lts" boolean DEFAULT false NOT NULL,
	"source_id" text NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "product_lifecycles_product_id_cycle_pk" PRIMARY KEY("product_id","cycle"),
	CONSTRAINT "product_lifecycles_support_until_check" CHECK (support_until IS NULL OR support_until ~ '^(yes|no|[0-9]{4}-[0-9]{2}-[0-9]{2})$'),
	CONSTRAINT "product_lifecycles_eol_check" CHECK (eol IS NULL OR eol ~ '^(yes|no|[0-9]{4}-[0-9]{2}-[0-9]{2})$')
);
--> statement-breakpoint
CREATE TABLE "product_releases" (
	"product_id" integer NOT NULL,
	"version" text NOT NULL,
	"released_on" date,
	"url" text,
	"source_id" text NOT NULL,
	CONSTRAINT "product_releases_product_id_version_pk" PRIMARY KEY("product_id","version")
);
--> statement-breakpoint
ALTER TABLE "identifiers" DROP CONSTRAINT "identifiers_kind_check";--> statement-breakpoint
ALTER TABLE "product_lifecycles" ADD CONSTRAINT "product_lifecycles_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_lifecycles" ADD CONSTRAINT "product_lifecycles_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_releases" ADD CONSTRAINT "product_releases_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_releases" ADD CONSTRAINT "product_releases_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identifiers" ADD CONSTRAINT "identifiers_kind_check" CHECK (kind IN ('package', 'cpe', 'wordpress-plugin', 'wordpress-theme', 'github-repo', 'cve-name', 'endoflife-date', 'keyword'));