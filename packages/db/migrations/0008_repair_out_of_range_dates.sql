-- A Source date outside years 1 to 9999 has no ISO 8601 form the API can send
-- (ADR-0029), so it counts as unknown. New rows are clamped when stored; this
-- clears the ones stored before that.
UPDATE "advisories" SET "published_at" = NULL WHERE "published_at" < '0001-01-01 00:00:00+00' OR "published_at" >= '10000-01-01 00:00:00+00';--> statement-breakpoint
UPDATE "advisories" SET "modified_at" = NULL WHERE "modified_at" < '0001-01-01 00:00:00+00' OR "modified_at" >= '10000-01-01 00:00:00+00';--> statement-breakpoint
UPDATE "advisories" SET "exploited_at" = NULL WHERE "exploited_at" < '0001-01-01 00:00:00+00' OR "exploited_at" >= '10000-01-01 00:00:00+00';--> statement-breakpoint
UPDATE "source_records" SET "modified_at" = NULL WHERE "modified_at" < '0001-01-01 00:00:00+00' OR "modified_at" >= '10000-01-01 00:00:00+00';--> statement-breakpoint
UPDATE "bulletins" SET "published_at" = NULL WHERE "published_at" < '0001-01-01 00:00:00+00' OR "published_at" >= '10000-01-01 00:00:00+00';
