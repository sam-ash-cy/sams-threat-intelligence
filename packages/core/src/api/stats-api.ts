import { z } from "zod";
import { commaList, isoDateTime, slugSchema } from "./api-fields.ts";

/** How many 7-day weeks `GET /api/stats` counts: a tile's sparkline (ADR-0016). */
export const STATS_WEEKS = 12;

/** `GET /api/stats` query: the whole Catalog, one Category, or some Products (the Following view). */
export const statsQuerySchema = z.object({
  category: slugSchema.optional(),
  product: commaList(slugSchema, 200).optional(),
  /** A Product of one of these Vendors; with `product`, either one counts (ADR-0060). */
  vendor: commaList(slugSchema, 200).optional(),
});
export type StatsQuery = z.output<typeof statsQuerySchema>;

const weeklyCounts = z.array(z.number().int().min(0)).length(STATS_WEEKS);

/**
 * The four stat tiles (ADR-0016, ADR-0030). Each array holds 12 counts of
 * 7-day weeks, oldest first; the last week ends at `to`. Advisories count
 * only exact and name Matches, as the list does (ADR-0005).
 */
export const statsResponseSchema = z.object({
  to: isoDateTime,
  /** Matched Advisories published that week. */
  newAdvisories: weeklyCounts,
  /** Of those, the Critical ones. */
  critical: weeklyCounts,
  /** Matched Advisories CISA added to KEV that week. */
  exploited: weeklyCounts,
  /** Bulletins published that week. */
  bulletins: weeklyCounts,
});
export type StatsResponse = z.output<typeof statsResponseSchema>;
