CREATE TABLE "merge_code_state" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"version" text NOT NULL,
	CONSTRAINT "merge_code_state_one_row_check" CHECK (id = 1)
);
