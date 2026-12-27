CREATE TABLE "advisory_epss" (
	"advisory_id" integer PRIMARY KEY NOT NULL,
	"score" double precision NOT NULL
);
--> statement-breakpoint
-- The scores of the Advisories already stored; from here on `refreshAdvisoryEpss` keeps them.
-- Filled before the foreign key exists: checking it row by row took minutes on the full database.
INSERT INTO "advisory_epss" ("advisory_id", "score")
SELECT a."advisory_id", max(e."score") FROM "aliases" a JOIN "epss_scores" e ON e."cve_id" = a."alias" GROUP BY 1;--> statement-breakpoint
ALTER TABLE "advisory_epss" ADD CONSTRAINT "advisory_epss_advisory_id_advisories_id_fk" FOREIGN KEY ("advisory_id") REFERENCES "public"."advisories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ANALYZE "advisory_epss";
