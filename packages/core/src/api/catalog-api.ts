import { z } from "zod";
import { CATEGORY_ICONS, CATEGORY_KINDS } from "../domain/catalog.ts";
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
 *   GET /api/categories          every active Category with its kind, parents, text and counts
 *   GET /api/categories/:slug    one active Category with its Products, children, text and links
 *   GET /api/products?slug=      some Products by slug, with their names (ADR-0032)
 *   GET /api/products/:slug      one Product: its Vendor, Categories, Identifiers, feeds and Coverage
 *   GET /api/vendors?slug=       every Vendor, or some by slug, with their Products' slugs (ADR-0060)
 *   GET /api/vendors/:slug       one Vendor: its text, links, Products and their Coverage
 *
 * A Category's or Product's Advisories come from
 * `GET /api/advisories?category=` or `?product=`, and Bulletins from
 * `GET /api/bulletins`, so every list pages the same way.
 */

const categoryKindSchema = z.enum(CATEGORY_KINDS);
const categoryIconSchema = z.enum(CATEGORY_ICONS).nullable();

/**
 * Inactive Categories (ADR-0039) are left out everywhere, also as parents,
 * children and related Categories.
 */
export const categoryListResponseSchema = z.object({
  items: z.array(
    categoryLinkSchema.extend({
      /** Its own Products. */
      productCount: z.number().int(),
      /** Distinct Products in it and in the Categories under it. */
      totalProductCount: z.number().int(),
      /**
       * Advisories passing a top-level advisory-filter Category's filter; null for any
       * other Category, so the list stays cheap.
       */
      advisoryCount: z.number().int().nullable(),
      /** How many official links it has. */
      linkCount: z.number().int(),
      /** Plain text, shown escaped. */
      description: z.string().nullable(),
      kind: categoryKindSchema,
      /** Its parents, each with this Category's position among that parent's children. */
      parents: z.array(z.object({ slug: z.string(), position: z.number().int() })),
      icon: categoryIconSchema,
      featured: z.boolean(),
      /** A top-level section (ADR-0040). With no sections yet, parentless Categories are the top level. */
      section: z.boolean(),
    }),
  ),
});
export type CategoryListResponse = z.output<typeof categoryListResponseSchema>;

export const categoryPageResponseSchema = categoryLinkSchema.extend({
  kind: categoryKindSchema,
  /** Plain text, shown escaped. */
  description: z.string().nullable(),
  icon: categoryIconSchema,
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  featured: z.boolean(),
  parents: z.array(categoryLinkSchema),
  /** Child Categories, in their order under this one. */
  children: z.array(categoryLinkSchema.extend({ kind: categoryKindSchema })),
  related: z.array(categoryLinkSchema),
  /** Official https links. */
  links: z.array(z.object({ label: z.string(), url: z.string() })),
  products: z.array(productLinkSchema),
  /** An advisory-filter Category's rule in words, e.g. "CWE-89" (ADR-0041); null for other kinds. */
  filterRule: z.string().nullable(),
  /** How many Advisories pass the filter, by the list's own query; null for other kinds. */
  advisoryCount: z.number().int().nullable(),
});
export type CategoryPageResponse = z.output<typeof categoryPageResponseSchema>;

/** A Vendor as a link: its slug and name. */
export const vendorLinkSchema = z.object({ slug: z.string(), name: z.string() });

export const productPageResponseSchema = productLinkSchema.extend({
  /** The Vendor that makes it, if the Catalog names one (ADR-0060). */
  vendor: vendorLinkSchema.nullable(),
  /** Our own plain text from the Catalog, shown escaped (ADR-0061). */
  description: z.string().nullable(),
  /** Its official https website. */
  website: z.string().nullable(),
  categories: z.array(categoryLinkSchema),
  identifiers: z.array(identifierLabelSchema),
  /** RSS or Atom feeds whose posts become this Product's Bulletins. */
  feeds: z.array(z.string()),
  /**
   * Release cycles with their support dates (ADR-0045), newest first.
   * `supportUntil` and `eol`: a date, `yes` (ended), `no` (not ended) or null
   * (not tracked). Version strings are Source text.
   */
  lifecycle: z.array(
    z.object({
      cycle: z.string(),
      releasedOn: z.string().nullable(),
      latestVersion: z.string().nullable(),
      latestOn: z.string().nullable(),
      supportUntil: z.string().nullable(),
      eol: z.string().nullable(),
      lts: z.boolean(),
    }),
  ),
  /** The newest releases a Source states, at most 10 (ADR-0045). */
  releases: z.array(
    z.object({
      version: z.string(),
      releasedOn: z.string().nullable(),
      url: z.string().nullable(),
    }),
  ),
  /** Who said the lifecycle and releases, from our own attribution (ADR-0043); null without data. */
  lifecycleSource: z
    .object({ name: z.string(), homepage: z.string(), notice: z.string().nullable() })
    .nullable(),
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

/** `GET /api/vendors` query: left out, every Vendor; else up to 200 slugs (the Following list). */
export const vendorListQuerySchema = z.object({ slug: commaList(slugSchema, 200).optional() });
export type VendorListQuery = z.output<typeof vendorListQuerySchema>;

/**
 * Vendors by name, each with its Products' slugs, so Following a Vendor means
 * every Product it has now (ADR-0060). A slug not in the Catalog is left out.
 */
export const vendorListResponseSchema = z.object({
  items: z.array(vendorLinkSchema.extend({ productSlugs: z.array(z.string()) })),
});
export type VendorListResponse = z.output<typeof vendorListResponseSchema>;

/** `GET /api/vendors/:slug`: text from the Catalog only, never Source data (ADR-0060). */
export const vendorPageResponseSchema = vendorLinkSchema.extend({
  /** Plain text, shown escaped. */
  description: z.string().nullable(),
  /** https links. */
  website: z.string().nullable(),
  securityUrl: z.string().nullable(),
  /** Its Products, by name. */
  products: z.array(productLinkSchema),
  /** The Coverage of its Products together (ADR-0034, ADR-0060). */
  coverage: z.object({
    /** Slugs of the Products that no working Source can report on. */
    uncoveredProducts: z.array(z.string()),
    /** Each Source that can report on any of them, its feeds included. */
    sources: z.array(
      z.object({
        sourceId: z.string(),
        /** The Source's name from our own attribution (ADR-0014). */
        name: z.string(),
        /** The URL of a feed Source, to tell two feeds of one host apart; else null. */
        feedUrl: z.string().nullable(),
        /** Null until its first Sync. */
        status: z.enum(COVERAGE_STATUSES).nullable(),
        /** How many of the Vendor's Products it can report on. */
        productCount: z.number().int(),
      }),
    ),
  }),
});
export type VendorPageResponse = z.output<typeof vendorPageResponseSchema>;
