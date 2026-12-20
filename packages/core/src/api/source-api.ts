import { z } from "zod";
import { COVERAGE_STATUSES, ROUTES } from "../domain/source.ts";
import { isoDateTime, sourceAttributionSchema } from "./api-fields.ts";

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
