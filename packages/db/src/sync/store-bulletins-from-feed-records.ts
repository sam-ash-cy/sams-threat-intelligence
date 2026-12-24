import { feedBulletinPayloadSchema, newsLinkKey } from "@sti/core";
import { eq, inArray, sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { bulletins, products, sourceRecords } from "../schema.ts";

/**
 * Builds the Bulletins of one feed Source from its stored Source Records
 * (ADR-0012). The records are the raw truth (ADR-0007), so this can be run
 * again at any time: Bulletins are upserted by (Source, external ID), and the
 * first time a Bulletin was seen is kept.
 *
 * A record whose Product has left the Catalog is skipped; a record from a feed
 * Categories own has no Product and is kept (ADR-0042). A payload that is not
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
    .select({ externalId: sourceRecords.externalId, payload: sourceRecords.payload })
    .from(sourceRecords)
    .where(eq(sourceRecords.sourceId, sourceId));
  if (records.length === 0) return { stored: 0, skipped: 0 };

  const parsed = records.map((r) => ({
    externalId: r.externalId,
    payload: feedBulletinPayloadSchema.parse(r.payload),
  }));
  const slugs = [
    ...new Set(
      parsed.flatMap((r) => (r.payload.productSlug === null ? [] : [r.payload.productSlug])),
    ),
  ];
  const productRows =
    slugs.length === 0
      ? []
      : await db
          .select({ id: products.id, slug: products.slug })
          .from(products)
          .where(inArray(products.slug, slugs));
  const productIds = new Map(productRows.map((p) => [p.slug, p.id]));

  const rows = parsed.flatMap(({ externalId, payload }) => {
    const productId = payload.productSlug === null ? null : productIds.get(payload.productSlug);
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
