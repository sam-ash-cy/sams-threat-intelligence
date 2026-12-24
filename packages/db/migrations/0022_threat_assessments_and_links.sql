CREATE TABLE "threat_profile_links" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "threat_profile_links_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"profile_id" integer NOT NULL,
	"advisory_display_id" text,
	"bulletin_id" integer,
	"decision" text NOT NULL,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "threat_profile_links_decision_check" CHECK (decision IN ('confirmed', 'rejected')),
	CONSTRAINT "threat_profile_links_target_check" CHECK (num_nonnulls(advisory_display_id, bulletin_id) = 1)
);
--> statement-breakpoint
ALTER TABLE "threat_relations" DROP CONSTRAINT "threat_relations_from_id_to_id_type_source_id_pk";--> statement-breakpoint
ALTER TABLE "threat_relations" ADD CONSTRAINT "threat_relations_from_id_to_id_type_source_id_claim_pk" PRIMARY KEY("from_id","to_id","type","source_id","claim");--> statement-breakpoint
ALTER TABLE "threat_relations" ADD COLUMN "reason" text;--> statement-breakpoint
ALTER TABLE "threat_profile_links" ADD CONSTRAINT "threat_profile_links_profile_id_threat_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."threat_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "threat_profile_links" ADD CONSTRAINT "threat_profile_links_bulletin_id_bulletins_id_fk" FOREIGN KEY ("bulletin_id") REFERENCES "public"."bulletins"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "threat_profile_links_advisory_uq" ON "threat_profile_links" USING btree ("profile_id","advisory_display_id");--> statement-breakpoint
CREATE UNIQUE INDEX "threat_profile_links_bulletin_uq" ON "threat_profile_links" USING btree ("profile_id","bulletin_id");--> statement-breakpoint
CREATE INDEX "threat_profile_links_bulletin_idx" ON "threat_profile_links" USING btree ("bulletin_id");--> statement-breakpoint
ALTER TABLE "threat_relations" ADD CONSTRAINT "threat_relations_reason_check" CHECK ((claim = 'assessed') = (reason IS NOT NULL));