CREATE TABLE "admin_sign_in" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "admin_sign_in_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"event" text NOT NULL,
	"ip" text,
	"user_agent" text,
	"accept_language" text,
	"country" text,
	"cf_ray" text,
	"method" text,
	"path" text,
	"session_ref" text,
	"failure_count" integer
);
--> statement-breakpoint
DROP INDEX "admin_audit_at_idx";--> statement-breakpoint
CREATE INDEX "admin_sign_in_at_id_idx" ON "admin_sign_in" USING btree ("at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "admin_audit_at_id_idx" ON "admin_audit" USING btree ("at" DESC NULLS LAST,"id" DESC NULLS LAST);