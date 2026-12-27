import { z } from "zod";
import { PUBLISHER_KINDS } from "../domain/catalog.ts";
import {
  advisoryIdSchema,
  commaList,
  isoDateTime,
  MAX_FOLLOWED_PRODUCTS,
  pageLimitSchema,
  pageOffsetSchema,
  productLinkSchema,
  searchTextSchema,
  slugSchema,
} from "./api-fields.ts";
import { pageCursorSchema } from "./page-cursor.ts";

/**
 * `GET /api/bulletins`: the latest Bulletins, newest first, for
 * the Latest list, a Category's or a Product's Bulletins tab.
 */
export const bulletinListQuerySchema = z.object({
  category: slugSchema.optional(),
  product: commaList(slugSchema, MAX_FOLLOWED_PRODUCTS).optional(),
  /** A Product of one of these Vendors; with `product`, either one counts. */
  vendor: commaList(slugSchema, 200).optional(),
  /** Only feeds of these publisher kinds, e.g. `official,vendor`. */
  publisher: commaList(z.enum(PUBLISHER_KINDS), PUBLISHER_KINDS.length).optional(),
  /** Words in the title. */
  q: searchTextSchema.optional(),
  /** Bulletins naming one of this Advisory's Aliases: its news. */
  advisory: advisoryIdSchema.optional(),
  /** Only the Breaking strip: official and vendor items of the last 24 hours. */
  breaking: z.literal("true").optional(),
  /** Published on or after this ISO date-time: the This week page's news. */
  publishedFrom: z.iso.datetime({ offset: true }).pipe(z.coerce.date()).optional(),
  cursor: pageCursorSchema.optional(),
  limit: pageLimitSchema,
  /** Items to skip, for a page by number; with `cursor`, counted after it. */
  offset: pageOffsetSchema,
});
export type BulletinListQuery = z.output<typeof bulletinListQuerySchema>;

export const bulletinSummarySchema = z.object({
  title: z.string(),
  /** The post's link (http or https), or "" when the feed gave none. */
  url: z.string(),
  /**
   * Plain text; feed HTML was stripped before storing. Only the excerpt its
   * feed's terms allow, often "": "" until the terms are written.
   */
  summary: z.string(),
  publishedAt: isoDateTime.nullable(),
  /** Null for a Bulletin from a feed Categories own. */
  product: productLinkSchema.nullable(),
  /**
   * The feed's Source, e.g. `feed:www.php.net/feed.atom`, its name in our own
   * words, and its publisher kind from the Catalog; null when not recorded.
   */
  source: z.object({
    id: z.string(),
    name: z.string(),
    publisherKind: z.enum(PUBLISHER_KINDS).nullable(),
  }),
});
export type BulletinSummary = z.output<typeof bulletinSummarySchema>;

export const bulletinListResponseSchema = z.object({
  items: z.array(bulletinSummarySchema),
  /** How many pass the filters, over every page. */
  total: z.number().int().min(0),
  /** Pass as `cursor` for the next page; null on the last page. */
  nextCursor: z.string().nullable(),
});
export type BulletinListResponse = z.output<typeof bulletinListResponseSchema>;

/** `GET /api/bulletins/publishers`: the publisher kinds that have posted at least one Bulletin, so News offers only filters that can show something. */
export const newsPublishersResponseSchema = z.object({
  items: z.array(z.enum(PUBLISHER_KINDS)),
});
export type NewsPublishersResponse = z.output<typeof newsPublishersResponseSchema>;
