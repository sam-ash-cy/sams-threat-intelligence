import { z } from "zod";
import { COVERAGE_STATUSES, ROUTES } from "../domain/source.ts";
import {
  TERMS_COMMERCIAL,
  TERMS_DISPLAY,
  TERMS_REDISTRIBUTE,
  TERMS_REVIEW,
  TERMS_STORE,
} from "../sources/source-terms.ts";
import { FRESHNESS_STATES } from "../sources/summarize-source-freshness.ts";
import { isoDateTime, sourceAttributionSchema } from "./api-fields.ts";

/** A Source's terms, as shown on /about. Our own text, never secrets. */
export const sourceTermsSchema = z.object({
  credit: z.string(),
  store: z.enum(TERMS_STORE),
  display: z.enum(TERMS_DISPLAY),
  redistribute: z.enum(TERMS_REDISTRIBUTE),
  commercial: z.enum(TERMS_COMMERCIAL),
  reviewedAt: z.string(),
  review: z.enum(TERMS_REVIEW),
  caveats: z.string(),
});

/**
 * `GET /api/sources`: every Source with its health and attribution, for
 * /about and the Coverage tab, with the site's overall
 * freshness for the footer and banner.
 */
export const sourceListResponseSchema = z.object({
  freshness: z.enum(FRESHNESS_STATES),
  /**
   * How many Sources are failing or overdue. This, `freshness` and `healthy` leave news feeds
   * out: a third-party feed that dies must not mark the whole site late.
   */
  sourcesBehind: z.number().int().nonnegative(),
  /** The rule `/health/sync` alerts on: not stale, and none failing for over a day. */
  healthy: z.boolean(),
  items: z.array(
    z.object({
      id: z.string(),
      route: z.enum(ROUTES),
      /** Null for a Source no longer registered. */
      attribution: sourceAttributionSchema.nullable(),
      /** Whether it reports Advisories, so the Advisory list can filter by it. */
      reportsAdvisories: z.boolean(),
      /** Null for a Source no longer registered. */
      terms: sourceTermsSchema.nullable(),
      /** Null until its first Sync. */
      status: z.enum(COVERAGE_STATUSES).nullable(),
      lastAttemptAt: isoDateTime.nullable(),
      lastSuccessAt: isoDateTime.nullable(),
      /** When the current run of failures began; null while working. */
      failingSince: isoDateTime.nullable(),
      /** Our own short summary of the last failure, never upstream text. */
      lastError: z.string().nullable(),
      /** How often the schedule runs it; null if it does not, or it is no longer registered. */
      syncIntervalMinutes: z.number().int().positive().nullable(),
      /** Failing or overdue by the server's rule; `sourcesBehind` counts these, news feeds left out. */
      behind: z.boolean(),
      /** A Sync is running now. */
      syncing: z.boolean(),
    }),
  ),
});
export type SourceListResponse = z.output<typeof sourceListResponseSchema>;
