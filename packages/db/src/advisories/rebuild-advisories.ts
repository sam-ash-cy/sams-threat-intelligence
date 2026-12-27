import {
  type AdvisoryDraftReader,
  type CatalogMatchIndex,
  matchAdvisoryToProducts,
  mergeAdvisoryDrafts,
} from "@sti/core";
import { and, eq, inArray, isNotNull, notExists, sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { advisories, aliases, mergeConflicts, sourceRecords } from "../schema.ts";
import { splitIntoBatches } from "../split-into-batches.ts";
import { applyMatchDecisions } from "./apply-match-decisions.ts";
import { lockRebuild, markRecordsPending } from "./mark-records-pending.ts";
import { type ReadCatalogMatchIndex, readCatalogMatchIndex } from "./read-catalog-match-index.ts";
import { readLatestKevCatalog } from "./read-latest-kev-catalog.ts";
import { markRecordsMerged, readRecordsToMerge } from "./read-records-to-merge.ts";
import { type SavedMatchCounts, saveMatches, type WantedMatch } from "./save-matches.ts";
import { type SavedAdvisoryCounts, saveMergedAdvisories } from "./save-merged-advisories.ts";

/**
 * Rebuilds Advisories and Matches from the stored Source Records, in batches:
 *
 *   1. take up to 500 records stored or changed since they were last merged,
 *      and every record related to them by an Alias or an Advisory;
 *   2. read each as a checked draft, and merge them by Alias (pure, in
 *      `@sti/core`), Exploited only for CVEs in the latest KEV catalog list;
 *   3. match each of those Advisories to the Catalog's Products, applying the
 *      Admin's decisions on possible Matches (`match_decisions`);
 *   4. write only the differences, and mark the records merged;
 *
 * until no record is pending. Then Advisories no record of a Source with a
 * reader still names are removed. Memory is bounded by a batch, not by the
 * database, and a Sync that changed ten records costs about ten records.
 *
 * `onlyChanged: false` (the default) first marks every record pending, so
 * everything is merged and matched again: after a Catalog or reader change.
 *
 * Each batch runs in one transaction, so a failure leaves the previous
 * Advisories in place and the batch's records pending, under a
 * transaction-scoped advisory lock, so two processes (the server's schedule
 * and `bun run rebuild-advisories`) never write at once. Running it twice in
 * a row changes nothing the second time.
 */

export interface RebuildSummary {
  readonly records: number;
  readonly drafts: number;
  /** Records whose reader returned null: withdrawn, rejected or not Advisories. */
  readonly skipped: number;
  /** Records whose reader failed or gave an invalid draft, per Source ID. */
  readonly unreadable: Readonly<Record<string, number>>;
  readonly advisories: SavedAdvisoryCounts;
  readonly matches: SavedMatchCounts;
  readonly conflicts: number;
}

const EMPTY: RebuildSummary = {
  records: 0,
  drafts: 0,
  skipped: 0,
  unreadable: {},
  advisories: { created: 0, updated: 0, deleted: 0, unchanged: 0 },
  matches: { added: 0, removed: 0, changed: 0, unchanged: 0 },
  conflicts: 0,
};

function addSummaries(a: RebuildSummary, b: RebuildSummary): RebuildSummary {
  const unreadable = { ...a.unreadable };
  for (const [source, n] of Object.entries(b.unreadable)) {
    unreadable[source] = (unreadable[source] ?? 0) + n;
  }
  return {
    records: a.records + b.records,
    drafts: a.drafts + b.drafts,
    skipped: a.skipped + b.skipped,
    unreadable,
    advisories: {
      created: a.advisories.created + b.advisories.created,
      updated: a.advisories.updated + b.advisories.updated,
      deleted: a.advisories.deleted + b.advisories.deleted,
      unchanged: a.advisories.unchanged + b.advisories.unchanged,
    },
    matches: {
      added: a.matches.added + b.matches.added,
      removed: a.matches.removed + b.matches.removed,
      changed: a.matches.changed + b.matches.changed,
      unchanged: a.matches.unchanged + b.matches.unchanged,
    },
    conflicts: a.conflicts + b.conflicts,
  };
}

export async function rebuildAdvisories(
  db: Database,
  input: {
    readonly readers: readonly AdvisoryDraftReader[];
    readonly now: Date;
    /** Merge only records stored or changed since the last rebuild. Default false. */
    readonly onlyChanged?: boolean;
  },
): Promise<RebuildSummary> {
  const sourceIds = [...new Set(input.readers.map((r) => r.sourceId))];
  if (input.onlyChanged !== true) {
    await db.transaction((tx) => markRecordsPending(tx, sourceIds));
  }
  let total = EMPTY;
  let catalog: ReadCatalogMatchIndex | null = null;
  for (;;) {
    const batch = await db.transaction(async (tx) => {
      await lockRebuild(tx);
      catalog = await readCatalogMatchIndex(tx, catalog);
      return rebuildOneBatch(tx, input, catalog.index);
    });
    if (batch === null) break;
    total = addSummaries(total, batch);
  }
  const deleted = await db.transaction(async (tx) => {
    await lockRebuild(tx);
    return removeUnbackedAdvisories(tx, sourceIds);
  });
  return {
    ...total,
    advisories: { ...total.advisories, deleted: total.advisories.deleted + deleted },
  };
}

async function rebuildOneBatch(
  db: Database,
  input: { readonly readers: readonly AdvisoryDraftReader[]; readonly now: Date },
  index: CatalogMatchIndex,
): Promise<RebuildSummary | null> {
  // A new KEV catalog changes Exploited for the CVEs in it and the ones that left it.
  const kev = await readLatestKevCatalog(db);
  const exploitedCveIds = kev.cveIds;
  const startAliases: string[] = [];
  // Marked merged with the batch, and only if no Sync stored a newer list meanwhile.
  const kevListMerged =
    kev.record?.pending === true ? [{ id: kev.record.id, hash: kev.record.hash, aliases: [] }] : [];
  if (kevListMerged.length > 0) {
    startAliases.push(...exploitedCveIds);
    const wereExploited = await db
      .select({ alias: aliases.alias })
      .from(aliases)
      .innerJoin(advisories, eq(aliases.advisoryId, advisories.id))
      .where(isNotNull(advisories.exploitedAt));
    startAliases.push(...wereExploited.map((a) => a.alias));
  }

  const read = await readRecordsToMerge(db, input.readers, startAliases);
  if (read === null) {
    // A list naming no CVE, with nothing Exploited: nothing to change.
    await markRecordsMerged(db, kevListMerged);
    return null;
  }
  const merged = mergeAdvisoryDrafts(read.drafts, { exploitedCveIds });
  const saved = await saveMergedAdvisories(db, {
    advisories: merged.advisories,
    conflicts: merged.conflicts,
    currentAdvisoryIds: read.currentAdvisoryIds,
    frozenAdvisoryIds: read.frozenAdvisoryIds,
    scopeAdvisoryIds: read.scopeAdvisoryIds,
    scopeRecordIds: read.recordIds,
    now: input.now,
  });

  const matched: WantedMatch[] = [];
  for (const advisory of merged.advisories) {
    const advisoryId = saved.idByDisplayId.get(advisory.displayId) as number;
    const matches = matchAdvisoryToProducts(
      {
        identifiers: advisory.affected.map((a) => a.identifier),
        references: advisory.cveRecordReferences,
        title: advisory.title,
        description: advisory.description,
      },
      index,
    );
    for (const m of matches) matched.push({ advisoryId, ...m });
  }
  // The Admin's confirmed and rejected possible Matches survive every rebuild.
  const displayIdById = new Map([...saved.idByDisplayId].map(([displayId, id]) => [id, displayId]));
  const wanted = await applyMatchDecisions(db, matched, (id) => displayIdById.get(id));
  // Frozen Advisories (linked to an unreadable record) keep their Matches as they are.
  const frozen = read.frozenAdvisoryIds;
  const matches = await saveMatches(
    db,
    wanted.filter((m) => !frozen.has(m.advisoryId)),
    input.now,
    frozen,
    new Set([...read.scopeAdvisoryIds, ...saved.idByDisplayId.values()]),
  );
  await markRecordsMerged(db, [...read.merged, ...kevListMerged]);

  return {
    records: read.counts.records,
    drafts: read.drafts.length,
    skipped: read.counts.skipped,
    unreadable: read.counts.unreadable,
    advisories: saved.counts,
    matches,
    conflicts: merged.conflicts.length,
  };
}

/**
 * Removes Advisories that no record of a Source with a reader is linked to
 * any more (their Source was removed, say), and conflicts none of whose
 * records is left. Returns how many Advisories it removed.
 */
async function removeUnbackedAdvisories(
  db: Database,
  sourceIds: readonly string[],
): Promise<number> {
  const backed = (id: typeof advisories.id) =>
    db
      .select({ one: sql`1` })
      .from(sourceRecords)
      .where(
        and(
          eq(sourceRecords.advisoryId, id),
          sourceIds.length === 0 ? sql`false` : inArray(sourceRecords.sourceId, [...sourceIds]),
        ),
      );
  // Found from the indexes alone, then deleted: one DELETE reads both tables whole, every rebuild.
  const unbacked = await db
    .select({ id: advisories.id })
    .from(advisories)
    .where(notExists(backed(advisories.id)));
  for (const slice of splitIntoBatches(unbacked, 5_000)) {
    await db.delete(advisories).where(
      inArray(
        advisories.id,
        slice.map((a) => a.id),
      ),
    );
  }

  const conflicts = await db.select().from(mergeConflicts);
  const recordIds = [...new Set(conflicts.flatMap((c) => c.sourceRecordIds as number[]))];
  const left = new Set<number>();
  for (const slice of splitIntoBatches(recordIds, 5_000)) {
    if (sourceIds.length === 0) break;
    const rows = await db
      .select({ id: sourceRecords.id })
      .from(sourceRecords)
      .where(
        and(inArray(sourceRecords.id, slice), inArray(sourceRecords.sourceId, [...sourceIds])),
      );
    for (const r of rows) left.add(r.id);
  }
  const gone = conflicts
    .filter((c) => !(c.sourceRecordIds as number[]).some((id) => left.has(id)))
    .map((c) => c.id);
  if (gone.length > 0) await db.delete(mergeConflicts).where(inArray(mergeConflicts.id, gone));
  return unbacked.length;
}

/** One line for logs and the CLI. Counts only: never record content. */
export function describeRebuild(summary: RebuildSummary): string {
  const a = summary.advisories;
  const m = summary.matches;
  const unreadable = Object.entries(summary.unreadable)
    .map(([source, n]) => `${source}: ${n}`)
    .join(", ");
  return (
    `Advisories: ${a.created} new, ${a.updated} changed, ${a.deleted} removed, ${a.unchanged} unchanged ` +
    `(from ${summary.drafts} of ${summary.records} records). ` +
    `Matches: ${m.added} new, ${m.changed} changed, ${m.removed} removed. ` +
    `Merge conflicts: ${summary.conflicts}.` +
    (unreadable === "" ? "" : ` Unreadable records: ${unreadable}.`)
  );
}
