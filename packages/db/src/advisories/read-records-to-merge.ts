import {
  type AdvisoryDraftReader,
  CISA_KEV_CATALOG_LIST_ID,
  CISA_KEV_SOURCE_ID,
  checkAdvisoryDraft,
  fitAdvisoryDraftToLimits,
  parseAlias,
  type SourcedAdvisoryDraft,
} from "@sti/core";
import { and, asc, eq, inArray, ne, or, sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { aliases, sourceRecords } from "../schema.ts";
import { splitIntoBatches } from "../split-into-batches.ts";

/**
 * Picks the next batch of records to merge, and reads them: up to `PENDING_RECORDS_PER_BATCH`
 * records stored or changed since they were last merged, then every record that shares an Alias
 * with them or is linked to the same Advisory, again and again until nothing new joins. That closed
 * set is exactly what the merge needs to rebuild those Advisories, so a rebuild never reads the
 * records nothing touched.
 *
 * Each record is turned into a checked draft. A record its reader returns
 * null for (withdrawn, rejected, not an Advisory) is skipped. A record whose
 * reader throws, or whose draft fails the check, is unreadable: counted, and
 * its Advisory is frozen as it is (`frozenAdvisoryIds`), so a broken reader
 * or an upstream format change never deletes stored Advisories. Nothing from
 * a record is logged.
 */

export const PENDING_RECORDS_PER_BATCH = 500;
const ALIASES_PER_QUERY = 1_000;
const IDS_PER_QUERY = 5_000;

export interface RecordsToMerge {
  readonly drafts: SourcedAdvisoryDraft[];
  /** Each readable record's current `advisory_id`, so only changes are written. */
  readonly currentAdvisoryIds: Map<number, number | null>;
  /** Advisories linked to an unreadable record: left untouched until it reads again. */
  readonly frozenAdvisoryIds: Set<number>;
  /** Every Advisory these records may change: linked to one, or holding one of their Aliases. */
  readonly scopeAdvisoryIds: Set<number>;
  /** Every record read. */
  readonly recordIds: Set<number>;
  /** What to store back on each record once merged: its Aliases and the hash it was read at. */
  readonly merged: { id: number; hash: string; aliases: string[] }[];
  readonly counts: {
    records: number;
    skipped: number;
    /** Unreadable records per Source ID. */
    readonly unreadable: Record<string, number>;
  };
}

const columns = {
  id: sourceRecords.id,
  sourceId: sourceRecords.sourceId,
  externalId: sourceRecords.externalId,
  payload: sourceRecords.payload,
  contentHash: sourceRecords.contentHash,
  advisoryId: sourceRecords.advisoryId,
  aliases: sourceRecords.aliases,
  modifiedAt: sourceRecords.modifiedAt,
  fetchedAt: sourceRecords.fetchedAt,
};
type Row = Pick<typeof sourceRecords.$inferSelect, keyof typeof columns>;

/** The KEV catalog list is not an Advisory record: `readLatestKevCatalog` reads it. */
const notKevList = or(
  ne(sourceRecords.sourceId, CISA_KEV_SOURCE_ID),
  ne(sourceRecords.externalId, CISA_KEV_CATALOG_LIST_ID),
);

const canonical = (list: readonly string[]) => [
  ...new Set(list.map((a) => parseAlias(a).id).filter((a) => a !== "")),
];

/**
 * Returns null when nothing is pending and `startAliases` is empty.
 * `startAliases` pulls in the records of those Aliases too, e.g. every CVE
 * whose Exploited flag a new KEV catalog changes.
 */
export async function readRecordsToMerge(
  db: Database,
  readers: readonly AdvisoryDraftReader[],
  startAliases: readonly string[] = [],
): Promise<RecordsToMerge | null> {
  const bySource = new Map(readers.map((r) => [r.sourceId, r]));
  const sourceIds = [...bySource.keys()];
  const ofReaders = and(inArray(sourceRecords.sourceId, sourceIds), notKevList);
  const pending =
    sourceIds.length === 0
      ? []
      : await db
          .select(columns)
          .from(sourceRecords)
          .where(and(eq(sourceRecords.mergePending, true), ofReaders))
          .orderBy(asc(sourceRecords.id))
          .limit(PENDING_RECORDS_PER_BATCH);
  if (pending.length === 0 && startAliases.length === 0) return null;

  const result: RecordsToMerge = {
    drafts: [],
    currentAdvisoryIds: new Map(),
    frozenAdvisoryIds: new Set(),
    scopeAdvisoryIds: new Set(),
    recordIds: new Set(),
    merged: [],
    counts: { records: 0, skipped: 0, unreadable: {} },
  };
  const seenAliases = new Set<string>();
  const aliasQueue: string[] = [];
  const advisoryQueue: number[] = [];
  const addAliases = (list: readonly string[]) => {
    for (const alias of canonical(list)) {
      if (seenAliases.has(alias)) continue;
      seenAliases.add(alias);
      aliasQueue.push(alias);
    }
  };
  const addAdvisory = (id: number | null) => {
    if (id === null || result.scopeAdvisoryIds.has(id)) return;
    result.scopeAdvisoryIds.add(id);
    advisoryQueue.push(id);
  };

  const visit = (row: Row) => {
    if (result.recordIds.has(row.id)) return;
    result.recordIds.add(row.id);
    result.counts.records += 1;
    const oldAliases = Array.isArray(row.aliases) ? (row.aliases as string[]) : [];
    addAliases(oldAliases);
    addAdvisory(row.advisoryId);
    const reader = bySource.get(row.sourceId) as AdvisoryDraftReader;
    try {
      const draft = reader.read({
        sourceId: row.sourceId,
        externalId: row.externalId,
        payload: row.payload,
        modifiedAt: row.modifiedAt,
      });
      const checked =
        draft === null ? null : checkAdvisoryDraft(fitAdvisoryDraftToLimits(draft), row.sourceId);
      result.currentAdvisoryIds.set(row.id, row.advisoryId);
      const own = checked === null ? [] : canonical(checked.aliases);
      result.merged.push({ id: row.id, hash: row.contentHash, aliases: own });
      if (checked === null) {
        result.counts.skipped += 1;
        return;
      }
      addAliases(own);
      result.drafts.push({
        sourceRecordId: row.id,
        sourceId: row.sourceId,
        origin: reader.origin,
        fetchedAt: row.fetchedAt,
        draft: checked,
      });
    } catch {
      if (row.advisoryId !== null) result.frozenAdvisoryIds.add(row.advisoryId);
      const { unreadable } = result.counts;
      unreadable[row.sourceId] = (unreadable[row.sourceId] ?? 0) + 1;
      // Merged as far as it can be: tried again when the record changes, or by a full rebuild.
      result.merged.push({ id: row.id, hash: row.contentHash, aliases: oldAliases });
    }
  };

  // Most related records were read already, and sending a payload again costs more than finding it.
  const unread = () =>
    sql`${sourceRecords.id} <> ALL (ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify([...result.recordIds])}::text::jsonb)::bigint))`;

  for (const row of pending) visit(row);
  addAliases(startAliases);
  while (aliasQueue.length > 0 || advisoryQueue.length > 0) {
    for (const chunk of splitIntoBatches(aliasQueue.splice(0), ALIASES_PER_QUERY)) {
      const list = sql`ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(chunk)}::text::jsonb))`;
      if (sourceIds.length > 0) {
        const rows = await db
          .select(columns)
          .from(sourceRecords)
          .where(and(sql`${sourceRecords.aliases} ?| ${list}`, ofReaders, unread()));
        for (const row of rows) visit(row);
      }
      const owners = await db
        .select({ advisoryId: aliases.advisoryId })
        .from(aliases)
        .where(inArray(aliases.alias, chunk));
      for (const { advisoryId } of owners) addAdvisory(advisoryId);
    }
    for (const chunk of splitIntoBatches(advisoryQueue.splice(0), IDS_PER_QUERY)) {
      if (sourceIds.length === 0) break;
      const rows = await db
        .select(columns)
        .from(sourceRecords)
        .where(and(inArray(sourceRecords.advisoryId, chunk), ofReaders, unread()));
      for (const row of rows) visit(row);
    }
  }
  return result;
}

/**
 * Stores each merged record's Aliases and clears its pending flag, unless a
 * Sync changed the record meanwhile: then it stays pending for the next batch.
 */
export async function markRecordsMerged(
  db: Database,
  merged: RecordsToMerge["merged"],
): Promise<void> {
  for (const slice of splitIntoBatches(merged, IDS_PER_QUERY)) {
    await db.execute(sql`
      UPDATE source_records AS r
      SET aliases = v.aliases, merge_pending = false
      FROM jsonb_to_recordset(${JSON.stringify(slice)}::text::jsonb)
        AS v(id bigint, hash text, aliases jsonb)
      WHERE r.id = v.id AND r.content_hash = v.hash`);
  }
}

/**
 * True when a record of a Source with a reader waits to be merged: stored by
 * another process, or marked pending by a Catalog load.
 */
export async function hasRecordsToMerge(
  db: Database,
  readers: readonly AdvisoryDraftReader[],
): Promise<boolean> {
  if (readers.length === 0) return false;
  const [row] = await db
    .select({ id: sourceRecords.id })
    .from(sourceRecords)
    .where(
      and(
        eq(sourceRecords.mergePending, true),
        inArray(
          sourceRecords.sourceId,
          readers.map((r) => r.sourceId),
        ),
      ),
    )
    .limit(1);
  return row !== undefined;
}
