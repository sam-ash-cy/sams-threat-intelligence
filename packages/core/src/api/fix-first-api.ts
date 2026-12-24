import { z } from "zod";
import { FIX_FIRST_METHOD, FIX_FIRST_TIER_LABELS } from "../ranking/rank-fix-first.ts";
import { advisorySummarySchema } from "./advisory-api.ts";
import { commaList, slugSchema } from "./api-fields.ts";

/** The most rows either list returns. */
export const FIX_FIRST_MAX_LIMIT = 100;

/**
 * `GET /api/fix-first`: the Advisories to fix first in one Category, some
 * Products, some Vendors (the Following list) or the whole Catalog, ranked in
 * tiers with their reasons (ADR-0047, ADR-0059).
 */
export const fixFirstQuerySchema = z
  .object({
    /** A products Category: the Advisories of its Products; an advisory-filter Category: those its filter passes. */
    category: slugSchema.optional(),
    product: commaList(slugSchema, 200).optional(),
    /** A Product of one of these Vendors; with `product`, either one counts (ADR-0060). */
    vendor: commaList(slugSchema, 200).optional(),
    /** The whole Catalog, for the Latest page (ADR-0059). */
    catalog: z.literal("true").optional(),
    /** How many of each list: 20 unless asked, never more than 100. */
    limit: z.coerce.number().int().min(1).max(FIX_FIRST_MAX_LIMIT).default(20),
  })
  // Ranking the whole Catalog reads every Matched Advisory, so it must be asked for.
  .refine((q) => [q.catalog, q.category, q.product, q.vendor].some((s) => s !== undefined), {
    message: "Give a category, product, vendor or catalog=true.",
    path: ["product"],
  });
export type FixFirstQuery = z.output<typeof fixFirstQuerySchema>;

/** One ranked Advisory row: its tier and why it is there. */
export const fixFirstItemSchema = advisorySummarySchema.extend({
  tier: z.number().int().min(1).max(5),
  tierLabel: z.enum(FIX_FIRST_TIER_LABELS),
  reasons: z.array(z.string()),
});
export type FixFirstItem = z.output<typeof fixFirstItemSchema>;

export const fixFirstResponseSchema = z.object({
  /** The ranking's rules, so a list can be checked against them (ADR-0047). */
  method: z.literal(FIX_FIRST_METHOD),
  /** Exact and name Matches, ranked. */
  items: z.array(fixFirstItemSchema),
  /** Advisories with only possible (keyword) Matches, ranked the same way (ADR-0005). */
  possible: z.array(fixFirstItemSchema),
});
export type FixFirstResponse = z.output<typeof fixFirstResponseSchema>;
