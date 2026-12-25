import { z } from "zod";

/**
 * The Source Record a feed Source stores for each feed item, and from which
 * the Bulletin is built. Every text field is already plain text:
 * feed HTML is stripped before storing. The Product is the one
 * whose Catalog entry lists the feed, the single case where a Source names a
 * Product itself. It is null for a feed Categories own.
 */
export const feedBulletinPayloadSchema = z.strictObject({
  productSlug: z.string().min(1).nullable(),
  feedUrl: z.url({ protocol: /^https$/ }),
  title: z.string(),
  /** The item's http(s) link, or "" when it had none we could trust. */
  url: z.union([z.literal(""), z.url({ protocol: /^https?$/ })]),
  summary: z.string(),
  publishedAt: z.iso.datetime({ offset: true }).nullable(),
  /** CVE, GHSA and PKSA IDs written in the title or summary. */
  aliases: z.array(z.string()),
});

export type FeedBulletinPayload = z.infer<typeof feedBulletinPayloadSchema>;
