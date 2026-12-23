CREATE TABLE "epss_scores" (
	"cve_id" text PRIMARY KEY NOT NULL,
	"score" double precision NOT NULL,
	"percentile" double precision NOT NULL,
	"score_date" date NOT NULL,
	"model_version" text NOT NULL,
	CONSTRAINT "epss_scores_range_check" CHECK (score BETWEEN 0 AND 1 AND percentile BETWEEN 0 AND 1)
);
