ALTER TABLE "source_records" ADD COLUMN "aliases" jsonb;--> statement-breakpoint
ALTER TABLE "source_records" ADD COLUMN "merge_pending" boolean DEFAULT true NOT NULL;--> statement-breakpoint
CREATE INDEX "source_records_aliases_idx" ON "source_records" USING gin ("aliases");--> statement-breakpoint
CREATE INDEX "source_records_merge_pending_idx" ON "source_records" USING btree ("id") WHERE merge_pending;