DROP INDEX "advisories_published_idx";--> statement-breakpoint
CREATE INDEX "advisories_published_id_idx" ON "advisories" USING btree ("published_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "advisories_text_search_idx" ON "advisories" USING gin (to_tsvector('english', "title" || ' ' || "description"));