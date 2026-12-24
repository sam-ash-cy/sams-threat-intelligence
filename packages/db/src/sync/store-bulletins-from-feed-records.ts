import { feedBulletinPayloadSchema, newsLinkKey } from "@sti/core";
import { eq, sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { bulletins, products, sourceRecords } from "../schema.ts";

/**
 * Builds the Bulletins of one feed Source from its stored Source Records
 * (ADR-0012). The records are the raw truth (ADR-0007), so this can be run
 * again at any time: Bulletins are upserted by (Source, external ID), and the
 * first time a Bulletin was seen is kept.
 *
 * Every record goes to the feed's current owner: the Product (or none, for a
 * feed Categories own) named by the records fetched last, so a feed moved
 * from a Product to a Category takes its older items along (ADR-0042). A
 * record whose Product has left the Catalog is skipped. A payload that is not
 * a Bulletin fails, because only the feed adapter writes these records.
 */

export interface StoredBulletinCounts {
  readonly stored: number;
  readonly skipped: number;
}

const BATCH_SIZE = 200;

export async function storeBulletinsFromFeedRecords(
  db: Database,
  sourceId: string,
): Promise<StoredBulletinCounts> {
  const records = await db
    .select({
      externalId: sourceRecords.externalId,
      payload: sourceRecords.payload,
      fetchedAt: sourceRecords.fetchedAt,
    })
    .from(sourceRecords)
    .where(eq(sourceRecords.sourceId, sourceId));
  if (records.length === 0) return { stored: 0, skipped: 0 };

  const parsed = records.map((r) => ({
    externalId: r.externalId,
    fetchedAt: r.fetchedAt,
    payload: feedBulletinPayloadSchema.parse(r.payload),
  }));
  // One Sync writes every item the feed still lists, so the latest records name its owner now.
  const latest = parsed.reduce((a, b) => (b.fetchedAt > a.fetchedAt ? b : a));
  const ownerSlug = latest.payload.productSlug;
  const [owner] =
    ownerSlug === null
      ? [{ id: null }]
      : await db.select({ id: products.id }).from(products).where(eq(products.slug, ownerSlug));
  const productId = owner?.id;

  const rows = parsed.flatMap(({ externalId, payload }) => {
    if (productId === undefined) return [];
    return [
      {
        productId,
        sourceId,
        externalId,
        title: payload.title,
        url: payload.url,
        summary: payload.summary,
        publishedAt: payload.publishedAt === null ? null : new Date(payload.publishedAt),
        aliases: payload.aliases,
        linkKey: newsLinkKey(payload.url),
      },
    ];
  });

  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    await db
      .insert(bulletins)
      .values(rows.slice(i, i + BATCH_SIZE))
      .onConflictDoUpdate({
        target: [bulletins.sourceId, bulletins.externalId],
        set: {
          productId: sql`excluded.product_id`,
          title: sql`excluded.title`,
          url: sql`excluded.url`,
          summary: sql`excluded.summary`,
          publishedAt: sql`excluded.published_at`,
          aliases: sql`excluded.aliases`,
          linkKey: sql`excluded.link_key`,
        },
      });
  }
  return { stored: rows.length, skipped: parsed.length - rows.length };
}
