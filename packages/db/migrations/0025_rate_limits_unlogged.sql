-- Rate-limit counts are only worth a minute (ADR-0055): skipping the WAL keeps each
-- hit cheap, and losing them on a crash is acceptable. drizzle-kit cannot say UNLOGGED.
ALTER TABLE "rate_limits" SET UNLOGGED;
