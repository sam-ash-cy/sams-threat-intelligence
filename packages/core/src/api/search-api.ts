import { z } from "zod";
import { SEVERITIES } from "../domain/advisory.ts";
import { categoryLinkSchema, productLinkSchema, searchTextSchema } from "./api-fields.ts";
import { bulletinSummarySchema } from "./bulletin-api.ts";
import { vendorLinkSchema } from "./catalog-api.ts";
import { threatProfileLinkSchema } from "./threat-profile-api.ts";

/**
 * `GET /api/search?q=`: one search across everything, for the ⌘K
 * palette and the search page. Words, an ID (CVE, GHSA or any Alias, a
 * CWE) and field filters (`kev:true cwe:89 epss>0.5`) in one text; at most
 * `SEARCH_MATCHES_PER_GROUP` results per group.
 */
export const searchQuerySchema = z.object({ q: searchTextSchema });
export type SearchQuery = z.output<typeof searchQuerySchema>;

export const SEARCH_MATCHES_PER_GROUP = 5;

export const searchResponseSchema = z.object({
  /**
   * The record a query that is only an ID names, to open at once: an
   * Advisory by any Alias, or the weakness Category of a CWE ID.
   */
  idMatch: z
    .discriminatedUnion("kind", [
      z.object({ kind: z.literal("advisory"), id: z.string() }),
      z.object({ kind: z.literal("category"), slug: z.string() }),
    ])
    .nullable(),
  /** The field filters understood, in words; null when there were none. */
  filter: z.string().nullable(),
  /** The ID match first, then by text rank, filtered by the field filters. */
  advisories: z.array(
    z.object({ id: z.string(), title: z.string(), severity: z.enum(SEVERITIES) }),
  ),
  products: z.array(productLinkSchema),
  vendors: z.array(vendorLinkSchema),
  /** A CWE's weakness Categories first, then by name. */
  categories: z.array(categoryLinkSchema),
  /** Newest first: Product and Category feed posts whose title has the words. */
  bulletins: z.array(bulletinSummarySchema),
  /** ATT&CK and MISP profiles by name, alias or exact ID. */
  threatProfiles: z.array(threatProfileLinkSchema),
  /**
   * How many match in each group, over every page: the list each group's "All" link
   * opens. `advisories` counts that list, `/api/advisories?q=`: Advisories of tracked Products.
   */
  counts: z.object({
    advisories: z.number().int().min(0),
    products: z.number().int().min(0),
    vendors: z.number().int().min(0),
    categories: z.number().int().min(0),
    bulletins: z.number().int().min(0),
    threatProfiles: z.number().int().min(0),
  }),
});
export type SearchResponse = z.output<typeof searchResponseSchema>;
