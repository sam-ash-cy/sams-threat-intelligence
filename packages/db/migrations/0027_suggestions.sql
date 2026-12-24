CREATE TABLE "suggestions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "suggestions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"product_name" text NOT NULL,
	"product_slug" text,
	"details" text NOT NULL,
	"suggested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decision" text,
	"decided_at" timestamp with time zone,
	CONSTRAINT "suggestions_kind_check" CHECK (kind IN ('product', 'identifier', 'feed', 'correction')),
	CONSTRAINT "suggestions_decision_check" CHECK (decision IN ('accepted', 'rejected'))
);
--> statement-breakpoint
CREATE INDEX "suggestions_waiting_idx" ON "suggestions" USING btree ("suggested_at") WHERE decision IS NULL;