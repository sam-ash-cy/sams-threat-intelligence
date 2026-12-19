ALTER TABLE "sync_cursors" ADD COLUMN "status" text;--> statement-breakpoint
ALTER TABLE "sync_cursors" ADD COLUMN "locked_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sync_cursors" ADD COLUMN "lock_token" text;--> statement-breakpoint
ALTER TABLE "sync_cursors" ADD CONSTRAINT "sync_cursors_status_check" CHECK (status IS NULL OR status IN ('working', 'failing', 'needs-key'));