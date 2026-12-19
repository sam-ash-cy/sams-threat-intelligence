CREATE TABLE "merge_conflicts" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "merge_conflicts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"key" text NOT NULL,
	"cve_ids" jsonb NOT NULL,
	"shared_aliases" jsonb NOT NULL,
	"source_record_ids" jsonb NOT NULL,
	"held_back_source_record_ids" jsonb NOT NULL,
	"first_detected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "merge_conflicts_key_unique" UNIQUE("key")
);
