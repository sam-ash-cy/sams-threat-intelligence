CREATE TABLE "advisory_ssvc" (
	"advisory_id" integer PRIMARY KEY NOT NULL,
	"exploitation" text,
	"automatable" boolean,
	"technical_impact" text,
	"assessed_at" timestamp with time zone,
	CONSTRAINT "advisory_ssvc_exploitation_check" CHECK (exploitation IS NULL OR exploitation IN ('none', 'poc', 'active')),
	CONSTRAINT "advisory_ssvc_technical_impact_check" CHECK (technical_impact IS NULL OR technical_impact IN ('partial', 'total'))
);
--> statement-breakpoint
CREATE TABLE "advisory_weaknesses" (
	"advisory_id" integer NOT NULL,
	"cwe_id" text NOT NULL,
	"sources" jsonb NOT NULL,
	"from_cisa_adp" boolean DEFAULT false NOT NULL,
	CONSTRAINT "advisory_weaknesses_advisory_id_cwe_id_pk" PRIMARY KEY("advisory_id","cwe_id"),
	CONSTRAINT "advisory_weaknesses_cwe_id_check" CHECK (cwe_id ~ '^CWE-[0-9]{1,7}$')
);
--> statement-breakpoint
ALTER TABLE "advisories" ADD COLUMN "cvss_vector" text;--> statement-breakpoint
ALTER TABLE "advisories" ADD COLUMN "kev_ransomware_use" boolean;--> statement-breakpoint
ALTER TABLE "advisories" ADD COLUMN "has_exploit_reference" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "advisory_ssvc" ADD CONSTRAINT "advisory_ssvc_advisory_id_advisories_id_fk" FOREIGN KEY ("advisory_id") REFERENCES "public"."advisories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advisory_weaknesses" ADD CONSTRAINT "advisory_weaknesses_advisory_id_advisories_id_fk" FOREIGN KEY ("advisory_id") REFERENCES "public"."advisories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "advisory_weaknesses_cwe_idx" ON "advisory_weaknesses" USING btree ("cwe_id");