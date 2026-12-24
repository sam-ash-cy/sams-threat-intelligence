import { and, eq, inArray } from "drizzle-orm";
import { splitIntoBatches } from "../catalog/load-catalog-into-db.ts";
import type { Database } from "../open-db.ts";
import { sourceRecords } from "../schema.ts";

const IDS_PER_DELETE = 1_000;

/**
 * Deletes a Source's stored records whose external IDs are not in `seen`,
 * after a Sync that read the Source's whole dataset (ADR-0052): what
 * upstream removed outright stops counting. Returns how many went.
 */
export async function deleteUnseenSourceRecords(
  db: Database,
  sourceId: string,
  seen: ReadonlySet<string>,
): Promise<number> {
  const stored = await db
    .select({ id: sourceRecords.id, externalId: sourceRecords.externalId })
    .from(sourceRecords)
    .where(eq(sourceRecords.sourceId, sourceId));
  const unseen = stored.filter((r) => !seen.has(r.externalId)).map((r) => r.id);
  for (const batch of splitIntoBatches(unseen, IDS_PER_DELETE)) {
    await db
      .delete(sourceRecords)
      .where(and(eq(sourceRecords.sourceId, sourceId), inArray(sourceRecords.id, batch)));
  }
  return unseen.length;
}
