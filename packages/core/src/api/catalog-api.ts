import { z } from "zod";
import { SEVERITIES } from "../domain/advisory.ts";
import { CATEGORY_ICONS, CATEGORY_KINDS, PUBLISHER_KINDS } from "../domain/catalog.ts";
import { COVERAGE_STATUSES } from "../domain/source.ts";
import { advisoryListItemSchema, vendorRemediationSchema } from "./advisory-api.ts";
import {
  categoryLinkSchema,
  commaList,
  identifierLabelSchema,
  isoDateTime,
  pageLimitSchema,
  pageOffsetSchema,
  productLinkSchema,
  slugSchema,
} from "./api-fields.ts";
import { pageCursorSchema } from "./page-cursor.ts";

/**
 * The Catalog routes:
 *
 *   GET /api/categories          every active Category with its kind, parents, text and counts
 *   GET /api/categories/:slug    one active Category with its Products, feeds, children, text and links
 *   GET /api/products?slug=      some Products by slug, with their names
 *   GET /api/products/:slug      one Product: its Vendor, Categories, Identifiers, feeds, lifecycle, stats and Coverage
 *   GET /api/products/:slug/fixes  its Advisories, newest first, with the versions and Patch links Sources state
 *   GET /api/vendors?slug=       every Vendor, or some by slug, with their Products' slugs
 *   GET /api/vendors/:slug       one Vendor: its text, links, Products and their Coverage
 *
 * A Category's or Product's Advisories come from
 * `GET /api/advisories?category=` or `?product=`, and Bulletins from
 * `GET /api/bulletins`, so every list pages the same way.
 */

const categoryKindSchema = z.enum(CATEGORY_KINDS);
const categoryIconSchema = z.enum(CATEGORY_ICONS).nullable();

/**
 * Inactive Categories are left out everywhere, also as parents,
 * children and related Categories.
 */
/** Sections in their file order, then the rest; each by name within its place. */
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
      /** How many Bulletins its own feeds hold. */
      feedItemCount: z.number().int(),
      /** Plain text, shown escaped. */
      description: z.string().nullable(),
      kind: categoryKindSchema,
      /** Its parents, each with this Category's position among that parent's children. */
      parents: z.array(z.object({ slug: z.string(), position: z.number().int() })),
      icon: categoryIconSchema,
      featured: z.boolean(),
      /** A top-level section. With no sections yet, parentless Categories are the top level. */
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
  /** The feeds it owns, by publisher; their Bulletins are in `GET /api/bulletins?category=`. */
  feeds: z.array(
    z.object({ url: z.string(), publisher: z.string(), publisherKind: z.enum(PUBLISHER_KINDS) }),
  ),
  /** An advisory-filter Category's rule in words, e.g. "CWE-89"; null for other kinds. */
  filterRule: z.string().nullable(),
  /** How many Advisories pass the filter, by the list's own query; null for other kinds. */
  advisoryCount: z.number().int().nullable(),
});
export type CategoryPageResponse = z.output<typeof categoryPageResponseSchema>;

/** A Vendor as a link: its slug and name. */
export const vendorLinkSchema = z.object({ slug: z.string(), name: z.string() });

export const productPageResponseSchema = productLinkSchema.extend({
  /** The Vendor that makes it, if the Catalog names one. */
  vendor: vendorLinkSchema.nullable(),
  /** Our own plain text from the Catalog, shown escaped. */
  description: z.string().nullable(),
  /** Its official https website. */
  website: z.string().nullable(),
  categories: z.array(categoryLinkSchema),
  identifiers: z.array(identifierLabelSchema),
  /** RSS or Atom feeds whose posts become this Product's Bulletins. */
  feeds: z.array(z.string()),
  /**
   * Release cycles with their support dates, newest first.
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
  /** The newest releases a Source states, at most 10. */
  releases: z.array(
    z.object({
      version: z.string(),
      releasedOn: z.string().nullable(),
      url: z.string().nullable(),
    }),
  ),
  /** Who said the lifecycle and releases, from our own attribution; null without data. */
  lifecycleSource: z
    .object({ name: z.string(), homepage: z.string(), notice: z.string().nullable() })
    .nullable(),
  /**
   * Its Advisories counted (exact and name Matches, as Fix this first ranks):
   * in all, Exploited (in CISA KEV), by severity, and per year published
   * (first seen when no date is published), oldest year first.
   */
  stats: z.object({
    advisories: z.number().int(),
    exploited: z.number().int(),
    bySeverity: z.record(z.enum(SEVERITIES), z.number().int()),
    byYear: z.array(
      z.object({
        year: z.number().int(),
        advisories: z.number().int(),
        exploited: z.number().int(),
      }),
    ),
  }),
  /**
   * Coverage: each Source that can report on this Product, from
   * our own Source definitions, with its health. Empty or none working means
   * the Product is not covered.
   */
  coverage: z.array(
    z.object({
      sourceId: z.string(),
      /** The Source's name from our own attribution. */
      name: z.string(),
      /** The Product's Identifiers this Source matches on, or the feed's URL. */
      matchesOn: z.array(z.string()),
      /** Null until its first Sync. */
      status: z.enum(COVERAGE_STATUSES).nullable(),
      lastAttemptAt: isoDateTime.nullable(),
      lastSuccessAt: isoDateTime.nullable(),
      /** Our own short summary of the last failure, never upstream text. */
      lastError: z.string().nullable(),
    }),
  ),
});
export type ProductPageResponse = z.output<typeof productPageResponseSchema>;

/** `GET /api/products/:slug/fixes` query: pages like the Advisory list. */
export const productFixesQuerySchema = z.object({
  cursor: pageCursorSchema.optional(),
  limit: pageLimitSchema,
  /** Items to skip, for a page by number; with `cursor`, counted after it. */
  offset: pageOffsetSchema,
});
export type ProductFixesQuery = z.output<typeof productFixesQuerySchema>;

/**
 * A Product's Advisories (exact and name Matches), newest first, each with
 * what its Sources state for this Product: affected versions and the
 * versions they say fix it, per Source, and Patch links.
 * Computed when read; ranges are never evaluated
 * against a version. Version strings are Source text.
 */
export const productFixesResponseSchema = z.object({
  items: z.array(
    advisoryListItemSchema.extend({
      /** One per Source that names this Product, its entries together, each list at most 10. */
      versions: z.array(
        z.object({
          sourceId: z.string(),
          /** The Source's name from our own attribution. */
          source: z.string(),
          affected: z.array(z.string()),
          fixed: z.array(z.string()),
        }),
      ),
      /** Links typed Patch, each once, with the first Source that gave it. */
      patches: z.array(z.object({ url: z.string(), source: z.string() })),
      /** CSAF and MSRC remediations naming this Product, each once, vendor fixes first; at most 10, each with at most 10 product names. */
      remediations: z.array(vendorRemediationSchema),
    }),
  ),
  /** How many pass the filters, over every page. */
  total: z.number().int().min(0),
  /** Pass as `cursor` for the next page; null on the last page. */
  nextCursor: z.string().nullable(),
});
export type ProductFixesResponse = z.output<typeof productFixesResponseSchema>;

/** `GET /api/products` query: left out, every Product (the A to Z page); else up to 200 slugs (the Following list). */
export const productListQuerySchema = z.object({ slug: commaList(slugSchema, 200).optional() });
export type ProductListQuery = z.output<typeof productListQuerySchema>;

/**
 * Advisories counted by severity, and how many are Exploited (in CISA KEV): exact and
 * name Matches only, as Fix this first ranks them. An Advisory counts once.
 */
export const advisoryCountsSchema = z.object({
  bySeverity: z.record(z.enum(SEVERITIES), z.number().int()),
  exploited: z.number().int(),
});
export type AdvisoryCounts = z.output<typeof advisoryCountsSchema>;

/**
 * The Products found, by name, each with its Vendor's name, its first Category by name
 * and its Advisories counted. A slug not in the Catalog is left out.
 */
export const productListResponseSchema = z.object({
  items: z.array(
    productLinkSchema.extend({
      vendor: z.string().nullable(),
      category: categoryLinkSchema.nullable(),
      advisories: advisoryCountsSchema,
    }),
  ),
  /** How many Vendors the Catalog has; only with the full list, for the Products page. */
  vendorCount: z.number().int().optional(),
});
export type ProductListResponse = z.output<typeof productListResponseSchema>;

/** `GET /api/vendors` query: left out, every Vendor; else up to 200 slugs (the Following list). */
export const vendorListQuerySchema = z.object({ slug: commaList(slugSchema, 200).optional() });
export type VendorListQuery = z.output<typeof vendorListQuerySchema>;

/**
 * Vendors by name, each with its Products' slugs, so Following a Vendor means
 * every Product it has now. A slug not in the Catalog is left out.
 */
export const vendorListResponseSchema = z.object({
  items: z.array(
    vendorLinkSchema.extend({
      productSlugs: z.array(z.string()),
      /** Its Products' Advisories together, each counted once. */
      advisories: advisoryCountsSchema,
    }),
  ),
  /** How many Products the Catalog has; only with the full list, for the Vendors page. */
  productCount: z.number().int().optional(),
});
export type VendorListResponse = z.output<typeof vendorListResponseSchema>;

/** `GET /api/vendors/:slug`: text from the Catalog only, never Source data. */
export const vendorPageResponseSchema = vendorLinkSchema.extend({
  /** Plain text, shown escaped. */
  description: z.string().nullable(),
  /** https links. */
  website: z.string().nullable(),
  securityUrl: z.string().nullable(),
  /** Its Products, by name. */
  products: z.array(productLinkSchema),
  /** The Coverage of its Products together. */
  coverage: z.object({
    /** Slugs of the Products that no working Source can report on. */
    uncoveredProducts: z.array(z.string()),
    /** Each Source that can report on any of them, its feeds included. */
    sources: z.array(
      z.object({
        sourceId: z.string(),
        /** The Source's name from our own attribution. */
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
