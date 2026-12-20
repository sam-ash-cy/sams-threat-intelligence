import { z } from "zod";
import { COVERAGE_STATUSES } from "../domain/source.ts";
import {
  categoryLinkSchema,
  commaList,
  identifierLabelSchema,
  isoDateTime,
  productLinkSchema,
  slugSchema,
} from "./api-fields.ts";

/**
 * The Catalog routes (ADR-0029):
 *
 *   GET /api/categories          every Category with its Product count
 *   GET /api/categories/:slug    one Category with its Products
 *   GET /api/products?slug=      some Products by slug, with their names (ADR-0032)
 *   GET /api/products/:slug      one Product: its Categories, Identifiers, feeds and Coverage
 *
 * A Category's or Product's Advisories come from
 * `GET /api/advisories?category=` or `?product=`, and Bulletins from
 * `GET /api/bulletins`, so every list pages the same way.
 */

export const categoryListResponseSchema = z.object({
  items: z.array(categoryLinkSchema.extend({ productCount: z.number().int() })),
});
export type CategoryListResponse = z.output<typeof categoryListResponseSchema>;

export const categoryPageResponseSchema = categoryLinkSchema.extend({
  products: z.array(productLinkSchema),
});
export type CategoryPageResponse = z.output<typeof categoryPageResponseSchema>;

export const productPageResponseSchema = productLinkSchema.extend({
  categories: z.array(categoryLinkSchema),
  identifiers: z.array(identifierLabelSchema),
  /** RSS or Atom feeds whose posts become this Product's Bulletins. */
  feeds: z.array(z.string()),
  /**
   * Coverage (ADR-0034): each Source that can report on this Product, from
   * our own Source definitions, with its health. Empty or none working means
   * the Product is not covered.
   */
  coverage: z.array(
    z.object({
      sourceId: z.string(),
      /** The Source's name from our own attribution (ADR-0014). */
      name: z.string(),
      /** The Product's Identifiers this Source matches on, or the feed's URL. */
      matchesOn: z.array(z.string()),
      /** Null until its first Sync. */
      status: z.enum(COVERAGE_STATUSES).nullable(),
      lastAttemptAt: isoDateTime.nullable(),
      lastSuccessAt: isoDateTime.nullable(),
      /** Our own short summary of the last failure, never upstream text (ADR-0022). */
      lastError: z.string().nullable(),
    }),
  ),
});
export type ProductPageResponse = z.output<typeof productPageResponseSchema>;

/** `GET /api/products` query: up to 200 slugs, so the Following list is one request. */
export const productListQuerySchema = z.object({ slug: commaList(slugSchema, 200) });
export type ProductListQuery = z.output<typeof productListQuerySchema>;

/** The Products found for those slugs, by name. A slug not in the Catalog is left out. */
export const productListResponseSchema = z.object({ items: z.array(productLinkSchema) });
export type ProductListResponse = z.output<typeof productListResponseSchema>;
