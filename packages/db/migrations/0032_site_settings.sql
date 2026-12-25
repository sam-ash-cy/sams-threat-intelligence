CREATE TABLE "site_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"name" text,
	"logo" text,
	"logo_type" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_settings_one_row_check" CHECK (id = 1),
	CONSTRAINT "site_settings_logo_type_check" CHECK ((logo IS NULL) = (logo_type IS NULL)),
	CONSTRAINT "site_settings_logo_type_known_check" CHECK (logo_type IS NULL OR logo_type IN ('image/png', 'image/webp', 'image/svg+xml'))
);
