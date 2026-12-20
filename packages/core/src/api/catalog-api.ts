import { z } from "zod";
import {
  categoryLinkSchema,
  commaList,
  identifierLabelSchema,
  productLinkSchema,
  slugSchema,
} from "./api-fields.ts";

/**
 * The Catalog routes (ADR-0029):
 *
 *   GET /api/categories          every Category with its Product count
 *   GET /api/categories/:slug    one Category with its Products
 *   GET /api/products?slug=      some Products by slug, with their names (ADR-0032)
 *   GET /api/products/:slug      one Product: its Categories, Identifiers and feeds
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
});
export type ProductPageResponse = z.output<typeof productPageResponseSchema>;

/** `GET /api/products` query: up to 200 slugs, so the Following list is one request. */
export const productListQuerySchema = z.object({ slug: commaList(slugSchema, 200) });
export type ProductListQuery = z.output<typeof productListQuerySchema>;

/** The Products found for those slugs, by name. A slug not in the Catalog is left out. */
export const productListResponseSchema = z.object({ items: z.array(productLinkSchema) });
export type ProductListResponse = z.output<typeof productListResponseSchema>;
