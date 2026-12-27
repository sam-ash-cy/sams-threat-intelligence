import { feedBulletinPayloadSchema, feedSourceId, newsLinkKey, titleWithPostId } from "@sti/core";
import { eq, sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { bulletins, products, sourceRecords } from "../schema.ts";
import { splitIntoBatches } from "../split-into-batches.ts";
import { readCatalogFeeds } from "./read-catalog-feeds.ts";

/**
 * Builds the Bulletins of one feed Source from its stored Source Records.
 * The records are the raw truth, so this can be run
 * again at any time: Bulletins are upserted by (Source, external ID), and the
 * first time a Bulletin was seen is kept.
 *
 * Every record goes to the feed's owner in the Catalog now: the Product that
 * lists it, or none for a feed Categories own, so a moved feed takes its older
 * items along, even after a 304. A feed no longer in the Catalog
 * stores nothing. A payload that is not a Bulletin fails, because only the
 * feed adapter writes these records.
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
    .select({ externalId: sourceRecords.externalId, payload: sourceRecords.payload })
    .from(sourceRecords)
    .where(eq(sourceRecords.sourceId, sourceId));
  if (records.length === 0) return { stored: 0, skipped: 0 };

  const parsed = records.map((r) => ({
    externalId: r.externalId,
    payload: feedBulletinPayloadSchema.parse(r.payload),
  }));
  const feed = (await readCatalogFeeds(db)).find((f) => feedSourceId(f.url) === sourceId);
  let productId: number | null | undefined = feed === undefined ? undefined : null;
  if (feed !== undefined && feed.productSlug !== null) {
    const [owner] = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.slug, feed.productSlug));
    productId = owner?.id;
  }

  const rows = parsed.flatMap(({ externalId, payload }) => {
    if (productId === undefined) return [];
    return [
      {
        productId,
        sourceId,
        externalId,
        title: titleWithPostId(payload.title, payload.url),
        url: payload.url,
        summary: payload.summary,
        publishedAt: payload.publishedAt === null ? null : new Date(payload.publishedAt),
        aliases: payload.aliases,
        linkKey: newsLinkKey(payload.url),
      },
    ];
  });

  for (const batch of splitIntoBatches(rows, BATCH_SIZE)) {
    await db
      .insert(bulletins)
      .values(batch)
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
        // Every Sync stores every record of the feed again: leave the unchanged ones alone.
        setWhere: sql`(${bulletins.productId}, ${bulletins.title}, ${bulletins.url}, ${bulletins.summary}, ${bulletins.publishedAt}, ${bulletins.aliases}, ${bulletins.linkKey}) IS DISTINCT FROM (excluded.product_id, excluded.title, excluded.url, excluded.summary, excluded.published_at, excluded.aliases, excluded.link_key)`,
      });
  }
  return { stored: rows.length, skipped: parsed.length - rows.length };
}
