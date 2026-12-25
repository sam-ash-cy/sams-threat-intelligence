ALTER TABLE "merge_conflicts" ADD COLUMN "dismissed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "source_skips" ADD COLUMN "dismissed_at" timestamp with time zone;