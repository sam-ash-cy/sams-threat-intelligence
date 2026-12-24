CREATE TABLE "capec_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"cwe_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "capec_entries_id_check" CHECK (id ~ '^CAPEC-[0-9]{1,7}$')
);
--> statement-breakpoint
CREATE TABLE "cwe_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cwe_entries_id_check" CHECK (id ~ '^CWE-[0-9]{1,7}$')
);
--> statement-breakpoint
CREATE INDEX "advisories_severity_idx" ON "advisories" USING btree ("severity");--> statement-breakpoint
CREATE INDEX "advisories_ransomware_idx" ON "advisories" USING btree ("id") WHERE kev_ransomware_use;--> statement-breakpoint
CREATE INDEX "advisories_exploit_reference_idx" ON "advisories" USING btree ("id") WHERE has_exploit_reference;--> statement-breakpoint
CREATE INDEX "advisories_attack_vector_idx" ON "advisories" USING btree (substring("cvss_vector" from '(?:^|/)AV:([NALP])'));--> statement-breakpoint
CREATE INDEX "advisories_affected_idx" ON "advisories" USING gin ("affected" jsonb_path_ops);--> statement-breakpoint
CREATE INDEX "aliases_malicious_idx" ON "aliases" USING btree ("advisory_id") WHERE alias LIKE 'MAL-%';