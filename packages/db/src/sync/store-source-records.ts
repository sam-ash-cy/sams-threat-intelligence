import { withinIsoYears } from "@sti/core";
import { sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { sourceRecords } from "../schema.ts";

/**
 * Stores raw Source Records exactly as fetched (ADR-0007, ADR-0013). Upserted
 * by (Source, external ID), so a repeated Sync is harmless: a record whose
 * payload hash is unchanged is not rewritten at all.
 */

export interface CheckedSourceRecord {
  readonly externalId: string;
  readonly payload: unknown;
  /** The payload as JSON text, from `checkSourceRecordDraft`; hashed to detect changes. */
  readonly payloadJson: string;
  readonly modifiedAt: Date | null;
}

export interface StoredRecordCounts {
  readonly inserted: number;
  readonly updated: number;
  readonly unchanged: number;
}

/** `xmax = 0` is true for a row this statement inserted, false for one it updated. */
const insertedFlag = sql<boolean>`(xmax = 0)`;

export function hashPayload(payloadJson: string): string {
  return new Bun.CryptoHasher("sha256").update(payloadJson).digest("hex");
}

export async function storeSourceRecords(
  db: Database,
  sourceId: string,
  records: readonly CheckedSourceRecord[],
  now: Date,
): Promise<StoredRecordCounts> {
  // One statement cannot upsert the same row twice: keep the last of any repeats.
  const unique = [...new Map(records.map((r) => [r.externalId, r])).values()];
  if (unique.length === 0) return { inserted: 0, updated: 0, unchanged: 0 };
  const rows = await db
    .insert(sourceRecords)
    .values(
      unique.map((r) => ({
        sourceId,
        externalId: r.externalId,
        payload: r.payload,
        contentHash: hashPayload(r.payloadJson),
        modifiedAt: withinIsoYears(r.modifiedAt),
        fetchedAt: now,
        mergePending: true,
      })),
    )
    .onConflictDoUpdate({
      target: [sourceRecords.sourceId, sourceRecords.externalId],
      set: {
        payload: sql`excluded.payload`,
        contentHash: sql`excluded.content_hash`,
        modifiedAt: sql`excluded.modified_at`,
        fetchedAt: sql`excluded.fetched_at`,
        // A changed record is merged again at the next rebuild (ADR-0028).
        mergePending: true,
      },
      setWhere: sql`${sourceRecords.contentHash} IS DISTINCT FROM excluded.content_hash`,
    })
    .returning({ inserted: insertedFlag });
  const inserted = rows.filter((r) => r.inserted).length;
  const updated = rows.length - inserted;
  return { inserted, updated, unchanged: records.length - inserted - updated };
}
