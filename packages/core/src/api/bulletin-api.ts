import { z } from "zod";
import {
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
  /** Words in the title (ADR-0048). */
  q: searchTextSchema.optional(),
  cursor: pageCursorSchema.optional(),
  limit: pageLimitSchema,
});
export type BulletinListQuery = z.output<typeof bulletinListQuerySchema>;

export const bulletinSummarySchema = z.object({
  title: z.string(),
  /** The post's link (http or https), or "" when the feed gave none. */
  url: z.string(),
  /**
   * Plain text; feed HTML was stripped before storing. For a Category feed's
   * Bulletin, only the excerpt its terms allow, often "" (ADR-0042, ADR-0043).
   */
  summary: z.string(),
  publishedAt: isoDateTime.nullable(),
  /** Null for a Bulletin from a feed Categories own (ADR-0042). */
  product: productLinkSchema.nullable(),
  /** The feed's Source, e.g. `feed:www.php.net/feed.atom`, and its name in our own words. */
  source: z.object({ id: z.string(), name: z.string() }),
});
export type BulletinSummary = z.output<typeof bulletinSummarySchema>;

export const bulletinListResponseSchema = z.object({
  items: z.array(bulletinSummarySchema),
  nextCursor: z.string().nullable(),
});
export type BulletinListResponse = z.output<typeof bulletinListResponseSchema>;
