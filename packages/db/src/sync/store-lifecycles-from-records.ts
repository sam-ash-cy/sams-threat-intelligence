import { endoflifeProductSchema } from "@sti/core";
import { and, asc, eq, isNull } from "drizzle-orm";
import { splitIntoBatches } from "../catalog/load-catalog-into-db.ts";
import type { Database } from "../open-db.ts";
import { identifiers, productLifecycles, productReleases, sourceRecords } from "../schema.ts";

const ROWS_PER_INSERT = 500;

/**
 * Rebuilds the lifecycles and releases of every Product with an
 * `endoflife-date` Identifier from the Source's stored records (ADR-0045).
 * The records are the raw truth (ADR-0007), so this replaces the Source's rows
 * whole: a removed Identifier or cycle leaves nothing behind.
 *
 * Returns the Identifiers that no stored record answers to (a typo, or an
 * alias such as `node` for `nodejs`).
 */
// shortcut: a product endoflife.date drops keeps its last record; delete unseen records if that happens.
export async function storeLifecyclesFromRecords(
  db: Database,
  sourceId: string,
): Promise<string[]> {
  const records = await db
    .select({
      productId: identifiers.productId,
      payload: sourceRecords.payload,
      fetchedAt: sourceRecords.fetchedAt,
    })
    .from(sourceRecords)
    .innerJoin(
      identifiers,
      and(eq(identifiers.kind, "endoflife-date"), eq(identifiers.value, sourceRecords.externalId)),
    )
    .where(eq(sourceRecords.sourceId, sourceId));

  const lifecycles: (typeof productLifecycles.$inferInsert)[] = [];
  const releases: (typeof productReleases.$inferInsert)[] = [];
  for (const { productId, payload, fetchedAt } of records) {
    for (const { latestUrl, ...cycle } of endoflifeProductSchema.parse(payload).cycles) {
      lifecycles.push({ ...cycle, productId, sourceId, observedAt: fetchedAt });
      if (cycle.latestVersion === null) continue;
      releases.push({
        productId,
        sourceId,
        version: cycle.latestVersion,
        releasedOn: cycle.latestOn,
        url: latestUrl,
      });
    }
  }

  await db.transaction(async (tx) => {
    await tx.delete(productLifecycles).where(eq(productLifecycles.sourceId, sourceId));
    await tx.delete(productReleases).where(eq(productReleases.sourceId, sourceId));
    // A Product with two endoflife-date names can repeat a cycle or version: the first wins.
    for (const batch of splitIntoBatches(lifecycles, ROWS_PER_INSERT)) {
      await tx.insert(productLifecycles).values(batch).onConflictDoNothing();
    }
    for (const batch of splitIntoBatches(releases, ROWS_PER_INSERT)) {
      await tx.insert(productReleases).values(batch).onConflictDoNothing();
    }
  });

  const unmatched = await db
    .select({ name: identifiers.value })
    .from(identifiers)
    .leftJoin(
      sourceRecords,
      and(eq(sourceRecords.sourceId, sourceId), eq(sourceRecords.externalId, identifiers.value)),
    )
    .where(and(eq(identifiers.kind, "endoflife-date"), isNull(sourceRecords.id)))
    .orderBy(asc(identifiers.value));
  return unmatched.map((u) => u.name);
}
