DROP INDEX "advisories_counted_idx";--> statement-breakpoint
DROP INDEX "advisories_attack_vector_idx";--> statement-breakpoint
CREATE INDEX "advisories_counted_idx" ON "advisories" USING btree ("id","severity","exploited_at","published_at","cvss_score","has_exploit_reference","cvss_vector");--> statement-breakpoint
CREATE INDEX "advisories_attack_vector_idx" ON "advisories" USING btree (split_part(split_part('/' || "cvss_vector", '/AV:', 2), '/', 1));--> statement-breakpoint
-- The new expression index has no statistics until the table is analyzed, and the planner guesses badly without them.
ANALYZE "advisories";
