import { z } from "zod";
import { PUBLISHER_KINDS } from "../domain/catalog.ts";
import {
  advisoryIdSchema,
  commaList,
  isoDateTime,
  pageLimitSchema,
  productLinkSchema,
  searchTextSchema,
  slugSchema,
} from "./api-fields.ts";
import { pageCursorSchema } from "./page-cursor.ts";

/**
 * `GET /api/bulletins`: the latest Bulletins (ADR-0012), newest first, for
 * the Latest list, a Category's or a Product's Bulletins tab (ADR-0029).
 */
export const bulletinListQuerySchema = z.object({
  category: slugSchema.optional(),
  product: commaList(slugSchema, 200).optional(),
  /** A Product of one of these Vendors; with `product`, either one counts (ADR-0060). */
  vendor: commaList(slugSchema, 200).optional(),
  /** Only feeds of these publisher kinds, e.g. `official,vendor` (ADR-0042). */
  publisher: commaList(z.enum(PUBLISHER_KINDS), PUBLISHER_KINDS.length).optional(),
  /** Words in the title (ADR-0048). */
  q: searchTextSchema.optional(),
  /** Bulletins naming one of this Advisory's Aliases: its news (ADR-0042). */
  advisory: advisoryIdSchema.optional(),
  /** Only the Breaking strip: official and vendor items of the last 24 hours (ADR-0042). */
  breaking: z.literal("true").optional(),
  /** Published on or after this ISO date-time: the This week page's news. */
  publishedFrom: z.iso.datetime({ offset: true }).pipe(z.coerce.date()).optional(),
  cursor: pageCursorSchema.optional(),
  limit: pageLimitSchema,
});
export type BulletinListQuery = z.output<typeof bulletinListQuerySchema>;

export const bulletinSummarySchema = z.object({
  title: z.string(),
  /** The post's link (http or https), or "" when the feed gave none. */
  url: z.string(),
  /**
   * Plain text; feed HTML was stripped before storing. Only the excerpt its
   * feed's terms allow, often "": "" until the terms are written (ADR-0042, ADR-0043).
   */
  summary: z.string(),
  publishedAt: isoDateTime.nullable(),
  /** Null for a Bulletin from a feed Categories own (ADR-0042). */
  product: productLinkSchema.nullable(),
  /**
   * The feed's Source, e.g. `feed:www.php.net/feed.atom`, its name in our own
   * words, and its publisher kind from the Catalog; null when not recorded (ADR-0042).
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
  nextCursor: z.string().nullable(),
});
export type BulletinListResponse = z.output<typeof bulletinListResponseSchema>;
