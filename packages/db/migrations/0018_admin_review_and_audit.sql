CREATE TABLE "admin_audit" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "admin_audit_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"action" text NOT NULL,
	"target" text NOT NULL,
	"before" jsonb,
	"after" jsonb
);
--> statement-breakpoint
CREATE TABLE "match_decisions" (
	"advisory_display_id" text NOT NULL,
	"product_slug" text NOT NULL,
	"decision" text NOT NULL,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_decisions_advisory_display_id_product_slug_pk" PRIMARY KEY("advisory_display_id","product_slug"),
	CONSTRAINT "match_decisions_decision_check" CHECK (decision IN ('confirmed', 'rejected'))
);
--> statement-breakpoint
ALTER TABLE "sync_cursors" ADD COLUMN "failing_since" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "admin_audit_at_idx" ON "admin_audit" USING btree ("at" DESC NULLS LAST);