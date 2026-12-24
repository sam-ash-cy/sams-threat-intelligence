CREATE TABLE "zero_day_labels" (
	"advisory_display_id" text PRIMARY KEY NOT NULL,
	"proof_url" text NOT NULL,
	"stated_by" text NOT NULL,
	"stated_on" date NOT NULL,
	"labelled_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "zero_day_labels_proof_url_check" CHECK (proof_url LIKE 'https://%')
);
