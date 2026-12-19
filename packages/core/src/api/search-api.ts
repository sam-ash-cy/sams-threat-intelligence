import { z } from "zod";
import { SEVERITIES } from "../domain/advisory.ts";
import { categoryLinkSchema, productLinkSchema, searchTextSchema } from "./api-fields.ts";

/**
 * `GET /api/search?q=`: the header search box (ADR-0016, ADR-0029).
 * Products and Categories whose name or slug contains the text (at most 10
 * each), and the Advisory with that exact display ID or Alias, if any.
 */
export const searchQuerySchema = z.object({ q: searchTextSchema });
export type SearchQuery = z.output<typeof searchQuerySchema>;

export const searchResponseSchema = z.object({
  advisories: z.array(
    z.object({ id: z.string(), title: z.string(), severity: z.enum(SEVERITIES) }),
  ),
  products: z.array(productLinkSchema),
  categories: z.array(categoryLinkSchema),
});
export type SearchResponse = z.output<typeof searchResponseSchema>;
