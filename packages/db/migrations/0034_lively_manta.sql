DROP INDEX "source_records_advisory_idx";--> statement-breakpoint
DROP INDEX "source_records_aliases_idx";--> statement-breakpoint
CREATE INDEX "source_records_advisory_source_idx" ON "source_records" USING btree ("advisory_id","source_id");--> statement-breakpoint
CREATE INDEX "source_records_aliases_idx" ON "source_records" USING gin ("aliases") WITH (fastupdate=false);