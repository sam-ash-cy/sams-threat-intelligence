import {
  type AdvisoryDraftReader,
  checkAdvisoryDraft,
  KEV_CATALOG_LIST_EXTERNAL_ID,
  KEV_SOURCE_ID,
  type SourcedAdvisoryDraft,
} from "@sti/core";
import { and, asc, gt, inArray, ne, or } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { sourceRecords } from "../schema.ts";

/**
 * Reads every stored Source Record of the Sources that have an Advisory draft
 * reader, and turns each into a checked draft (ADR-0026). Records are read in
 * pages, so the raw payloads never all sit in memory at once.
 *
 * A record the reader returns null for (withdrawn, rejected, not an Advisory)
 * is skipped. A record whose reader throws, or whose draft fails the check,
 * is counted as unreadable and skipped; the rest carry on. The Advisory it is
 * linked to is kept as it is (see `frozenAdvisoryIds`), so a broken reader
 * or an upstream format change never deletes stored Advisories. Nothing from
 * the record is logged (ADR-0022).
 */

export interface ReadDraftsResult {
  readonly drafts: SourcedAdvisoryDraft[];
  /** Each readable record's current `advisory_id`, so only changes are written. */
  readonly currentAdvisoryIds: Map<number, number | null>;
  /** Advisories linked to an unreadable record: left untouched until it reads again. */
  readonly frozenAdvisoryIds: Set<number>;
  readonly counts: {
    readonly records: number;
    readonly skipped: number;
    /** Unreadable records per Source ID. */
    readonly unreadable: Readonly<Record<string, number>>;
  };
}

export const RECORDS_PER_PAGE = 500;

export async function readAdvisoryDrafts(
  db: Database,
  readers: readonly AdvisoryDraftReader[],
): Promise<ReadDraftsResult> {
  const bySource = new Map(readers.map((r) => [r.sourceId, r]));
  const drafts: SourcedAdvisoryDraft[] = [];
  const currentAdvisoryIds = new Map<number, number | null>();
  const frozenAdvisoryIds = new Set<number>();
  const unreadable: Record<string, number> = {};
  let records = 0;
  let skipped = 0;
  if (bySource.size === 0) {
    return {
      drafts,
      currentAdvisoryIds,
      frozenAdvisoryIds,
      counts: { records, skipped, unreadable },
    };
  }

  let lastId = 0;
  for (;;) {
    const page = await db
      .select()
      .from(sourceRecords)
      .where(
        and(
          inArray(sourceRecords.sourceId, [...bySource.keys()]),
          gt(sourceRecords.id, lastId),
          // The KEV catalog list is not an Advisory record: `readLatestKevCatalog` reads it.
          or(
            ne(sourceRecords.sourceId, KEV_SOURCE_ID),
            ne(sourceRecords.externalId, KEV_CATALOG_LIST_EXTERNAL_ID),
          ),
        ),
      )
      .orderBy(asc(sourceRecords.id))
      .limit(RECORDS_PER_PAGE);
    for (const row of page) {
      records += 1;
      lastId = row.id;
      const reader = bySource.get(row.sourceId) as AdvisoryDraftReader;
      try {
        const draft = reader.read({
          sourceId: row.sourceId,
          externalId: row.externalId,
          payload: row.payload,
          modifiedAt: row.modifiedAt,
        });
        const checked = draft === null ? null : checkAdvisoryDraft(draft, row.sourceId);
        currentAdvisoryIds.set(row.id, row.advisoryId);
        if (checked === null) {
          skipped += 1;
          continue;
        }
        drafts.push({
          sourceRecordId: row.id,
          sourceId: row.sourceId,
          origin: reader.origin,
          fetchedAt: row.fetchedAt,
          draft: checked,
        });
      } catch {
        if (row.advisoryId !== null) frozenAdvisoryIds.add(row.advisoryId);
        unreadable[row.sourceId] = (unreadable[row.sourceId] ?? 0) + 1;
      }
    }
    if (page.length < RECORDS_PER_PAGE) break;
  }
  return {
    drafts,
    currentAdvisoryIds,
    frozenAdvisoryIds,
    counts: { records, skipped, unreadable },
  };
}
