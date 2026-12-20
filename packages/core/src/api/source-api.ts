import { z } from "zod";
import { COVERAGE_STATUSES, ROUTES } from "../domain/source.ts";
import {
  TERMS_COMMERCIAL,
  TERMS_DISPLAY,
  TERMS_REDISTRIBUTE,
  TERMS_REVIEW,
  TERMS_STORE,
} from "../sources/source-terms.ts";
import { isoDateTime, sourceAttributionSchema } from "./api-fields.ts";

/** A Source's terms, as shown on /about (ADR-0043). Our own text, never secrets. */
export const sourceTermsSchema = z.object({
  publisher: z.string(),
  homeUrl: z.string(),
  termsUrl: z.string(),
  licence: z.string(),
  attribution: z.string(),
  notices: z.array(z.string()).readonly(),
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
 * /about and the Coverage tab (ADR-0014, ADR-0029).
 */
export const sourceListResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      route: z.enum(ROUTES),
      /** Null for a Source no longer registered. */
      attribution: sourceAttributionSchema.nullable(),
      /** Null for a Source no longer registered. */
      terms: sourceTermsSchema.nullable(),
      /** Null until its first Sync. */
      status: z.enum(COVERAGE_STATUSES).nullable(),
      lastAttemptAt: isoDateTime.nullable(),
      lastSuccessAt: isoDateTime.nullable(),
      /** Our own short summary of the last failure, never upstream text (ADR-0022). */
      lastError: z.string().nullable(),
      /** A Sync is running now. */
      syncing: z.boolean(),
    }),
  ),
});
export type SourceListResponse = z.output<typeof sourceListResponseSchema>;
