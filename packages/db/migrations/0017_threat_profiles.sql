CREATE TABLE "threat_profile_aliases" (
	"profile_id" integer NOT NULL,
	"alias" text NOT NULL,
	CONSTRAINT "threat_profile_aliases_profile_id_alias_pk" PRIMARY KEY("profile_id","alias")
);
--> statement-breakpoint
CREATE TABLE "threat_profiles" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "threat_profiles_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"source_id" text NOT NULL,
	"external_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"source_modified_at" timestamp with time zone,
	CONSTRAINT "threat_profiles_kind_check" CHECK (kind IN ('actor', 'malware', 'tool', 'campaign', 'technique'))
);
--> statement-breakpoint
CREATE TABLE "threat_relations" (
	"from_id" integer NOT NULL,
	"to_id" integer NOT NULL,
	"type" text NOT NULL,
	"source_id" text NOT NULL,
	"claim" text NOT NULL,
	CONSTRAINT "threat_relations_from_id_to_id_type_source_id_pk" PRIMARY KEY("from_id","to_id","type","source_id"),
	CONSTRAINT "threat_relations_claim_check" CHECK (claim IN ('reported', 'assessed'))
);
--> statement-breakpoint
ALTER TABLE "sources" DROP CONSTRAINT "sources_route_check";--> statement-breakpoint
ALTER TABLE "threat_profile_aliases" ADD CONSTRAINT "threat_profile_aliases_profile_id_threat_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."threat_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "threat_profiles" ADD CONSTRAINT "threat_profiles_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "threat_relations" ADD CONSTRAINT "threat_relations_from_id_threat_profiles_id_fk" FOREIGN KEY ("from_id") REFERENCES "public"."threat_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "threat_relations" ADD CONSTRAINT "threat_relations_to_id_threat_profiles_id_fk" FOREIGN KEY ("to_id") REFERENCES "public"."threat_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "threat_relations" ADD CONSTRAINT "threat_relations_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "threat_profiles_source_external_uq" ON "threat_profiles" USING btree ("source_id","external_id");--> statement-breakpoint
CREATE INDEX "threat_profiles_kind_name_idx" ON "threat_profiles" USING btree ("kind","name");--> statement-breakpoint
CREATE INDEX "threat_relations_to_idx" ON "threat_relations" USING btree ("to_id");--> statement-breakpoint
ALTER TABLE "sources" ADD CONSTRAINT "sources_route_check" CHECK (route IN ('aggregator', 'feed', 'keyed', 'scrape', 'dataset'));