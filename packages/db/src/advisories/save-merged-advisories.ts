import type { MergeConflict, MergedAdvisory } from "@sti/core";
import { eq, inArray, sql } from "drizzle-orm";
import { splitIntoBatches } from "../catalog/load-catalog-into-db.ts";
import type { Database } from "../open-db.ts";
import { advisories, aliases, mergeConflicts, sourceRecords } from "../schema.ts";

/**
 * Makes the stored Advisories, Aliases, record links and merge conflicts in
 * scope equal the merge's result (ADR-0007, ADR-0026, ADR-0028). The scope is
 * one batch of the rebuild: the Advisories linked to its records or holding
 * one of their Aliases, and the conflicts naming one of its records; nothing
 * outside it is read or written. It compares and writes only the differences,
 * so running it again with the same result changes nothing: no row, ID or
 * timestamp.
 *
 * An Advisory keeps its database ID across rebuilds: a merged Advisory takes
 * the row already shown under its display ID, or else the row that already
 * holds one of its Aliases (so a GHSA that gains a CVE keeps its row and is
 * renamed). Rows no merged Advisory takes are deleted, with their Aliases and
 * Matches, unless they are frozen: linked to a record that could not be read
 * this time. A frozen Advisory is not changed at all, Aliases included, until
 * every record of it reads again, so a broken reader never degrades it.
 * First seen never moves later.
 */

export interface SavedAdvisoryCounts {
  readonly created: number;
  readonly updated: number;
  readonly deleted: number;
  readonly unchanged: number;
}

export interface SaveAdvisoriesResult {
  readonly counts: SavedAdvisoryCounts;
  /** The database ID of each merged Advisory, by display ID. */
  readonly idByDisplayId: ReadonlyMap<string, number>;
}

const ROWS_PER_STATEMENT = 500;
const IDS_PER_STATEMENT = 5_000;

type AdvisoryRow = typeof advisories.$inferSelect;

const sameTime = (a: Date | null, b: Date | null) =>
  a === null || b === null ? a === b : a.getTime() === b.getTime();

const scoreText = (score: number | null) => (score === null ? null : score.toFixed(1));

function rowValues(advisory: MergedAdvisory, existing: AdvisoryRow | undefined) {
  const firstSeenAt =
    existing !== undefined && existing.firstSeenAt < advisory.firstSeenAt
      ? existing.firstSeenAt
      : advisory.firstSeenAt;
  return {
    displayId: advisory.displayId,
    title: advisory.title,
    description: advisory.description,
    cvssScore: scoreText(advisory.cvssScore),
    cvssVersion: advisory.cvssVersion,
    severity: advisory.severity,
    affected: advisory.affected as unknown,
    publishedAt: advisory.publishedAt,
    modifiedAt: advisory.modifiedAt,
    firstSeenAt,
    exploitedAt: advisory.exploitedAt,
  };
}

function isUnchanged(row: AdvisoryRow, values: ReturnType<typeof rowValues>): boolean {
  return (
    row.displayId === values.displayId &&
    row.title === values.title &&
    row.description === values.description &&
    row.cvssScore === values.cvssScore &&
    row.cvssVersion === values.cvssVersion &&
    row.severity === values.severity &&
    Bun.deepEquals(row.affected, values.affected) &&
    sameTime(row.publishedAt, values.publishedAt) &&
    sameTime(row.modifiedAt, values.modifiedAt) &&
    sameTime(row.firstSeenAt, values.firstSeenAt) &&
    sameTime(row.exploitedAt, values.exploitedAt)
  );
}

/** Which stored row each merged Advisory takes over, if any. */
function assignRows(
  merged: readonly MergedAdvisory[],
  rows: readonly AdvisoryRow[],
  aliasOwners: ReadonlyMap<string, number>,
): Map<string, number> {
  const byDisplayId = new Map(rows.map((r) => [r.displayId, r.id]));
  const taken = new Set<number>();
  const assigned = new Map<string, number>();
  // First every Advisory still shown under the same ID keeps its row...
  for (const advisory of merged) {
    const id = byDisplayId.get(advisory.displayId);
    if (id !== undefined && !taken.has(id)) {
      assigned.set(advisory.displayId, id);
      taken.add(id);
    }
  }
  // ...then the rest take the oldest free row holding one of their Aliases.
  for (const advisory of merged) {
    if (assigned.has(advisory.displayId)) continue;
    const candidates = advisory.aliases
      .map((a) => aliasOwners.get(a.id))
      .filter((id): id is number => id !== undefined && !taken.has(id))
      .sort((a, b) => a - b);
    const id = candidates[0];
    if (id !== undefined) {
      assigned.set(advisory.displayId, id);
      taken.add(id);
    }
  }
  return assigned;
}

export async function saveMergedAdvisories(
  db: Database,
  input: {
    readonly advisories: readonly MergedAdvisory[];
    readonly conflicts: readonly MergeConflict[];
    /** Every readable record, with its current `advisory_id`. */
    readonly currentAdvisoryIds: ReadonlyMap<number, number | null>;
    /** Advisories to keep as they are, with their Aliases. */
    readonly frozenAdvisoryIds: ReadonlySet<number>;
    /** Every stored Advisory the batch may change (see `readRecordsToMerge`). */
    readonly scopeAdvisoryIds: ReadonlySet<number>;
    /** Every record of the batch: conflicts naming one are recomputed. */
    readonly scopeRecordIds: ReadonlySet<number>;
    readonly now: Date;
  },
): Promise<SaveAdvisoriesResult> {
  const { now } = input;
  const scope = [...input.scopeAdvisoryIds];
  const rows: AdvisoryRow[] = [];
  const storedAliases: (typeof aliases.$inferSelect)[] = [];
  for (const slice of splitIntoBatches(scope, IDS_PER_STATEMENT)) {
    rows.push(...(await db.select().from(advisories).where(inArray(advisories.id, slice))));
    storedAliases.push(
      ...(await db.select().from(aliases).where(inArray(aliases.advisoryId, slice))),
    );
  }
  const rowsById = new Map(rows.map((r) => [r.id, r]));
  const aliasOwners = new Map(storedAliases.map((a) => [a.alias, a.advisoryId]));

  const assigned = assignRows(input.advisories, rows, aliasOwners);

  // Rows nobody takes go first, so their display IDs are free to reuse.
  const keep = new Set([...assigned.values(), ...input.frozenAdvisoryIds]);
  const stale = rows.filter((r) => !keep.has(r.id)).map((r) => r.id);
  for (const slice of splitIntoBatches(stale, IDS_PER_STATEMENT)) {
    await db.delete(advisories).where(inArray(advisories.id, slice));
  }

  const idByDisplayId = new Map<string, number>();
  let created = 0;
  let updated = 0;
  let unchanged = 0;
  const toInsert: MergedAdvisory[] = [];
  for (const advisory of input.advisories) {
    const id = assigned.get(advisory.displayId);
    if (id === undefined) {
      toInsert.push(advisory);
      continue;
    }
    idByDisplayId.set(advisory.displayId, id);
    const row = rowsById.get(id) as AdvisoryRow;
    if (input.frozenAdvisoryIds.has(id)) {
      unchanged += 1;
      continue;
    }
    const values = rowValues(advisory, row);
    if (isUnchanged(row, values)) {
      unchanged += 1;
      continue;
    }
    await db
      .update(advisories)
      .set({ ...values, updatedAt: now })
      .where(eq(advisories.id, id));
    updated += 1;
  }
  for (const slice of splitIntoBatches(toInsert, ROWS_PER_STATEMENT)) {
    const inserted = await db
      .insert(advisories)
      .values(slice.map((a) => ({ ...rowValues(a, undefined), createdAt: now, updatedAt: now })))
      .returning({ id: advisories.id, displayId: advisories.displayId });
    for (const row of inserted) idByDisplayId.set(row.displayId, row.id);
    created += inserted.length;
  }

  await saveAliases(db, input.advisories, idByDisplayId, storedAliases, input.frozenAdvisoryIds);
  await linkSourceRecords(db, input.advisories, idByDisplayId, input.currentAdvisoryIds);
  await saveMergeConflicts(db, input.conflicts, now, input.scopeRecordIds);

  return {
    counts: { created, updated, deleted: stale.length, unchanged },
    idByDisplayId,
  };
}

async function saveAliases(
  db: Database,
  merged: readonly MergedAdvisory[],
  idByDisplayId: ReadonlyMap<string, number>,
  stored: readonly (typeof aliases.$inferSelect)[],
  frozen: ReadonlySet<number>,
): Promise<void> {
  const wanted = new Map<string, { advisoryId: number; kind: string }>();
  for (const advisory of merged) {
    const advisoryId = idByDisplayId.get(advisory.displayId) as number;
    for (const alias of advisory.aliases) wanted.set(alias.id, { advisoryId, kind: alias.kind });
  }
  // Rows of deleted Advisories are already gone (ON DELETE CASCADE); deleting again is harmless.
  // A frozen Advisory keeps its Aliases.
  const removed = stored
    .filter((a) => !wanted.has(a.alias) && !frozen.has(a.advisoryId))
    .map((a) => a.alias);
  for (const slice of splitIntoBatches(removed, IDS_PER_STATEMENT)) {
    await db.delete(aliases).where(inArray(aliases.alias, slice));
  }
  const storedByAlias = new Map(stored.map((a) => [a.alias, a]));
  const changed = [...wanted]
    .filter(([alias, w]) => {
      const s = storedByAlias.get(alias);
      return s === undefined || s.advisoryId !== w.advisoryId || s.kind !== w.kind;
    })
    .map(([alias, w]) => ({ alias, advisoryId: w.advisoryId, kind: w.kind }));
  for (const slice of splitIntoBatches(changed, ROWS_PER_STATEMENT)) {
    await db
      .insert(aliases)
      .values(slice)
      .onConflictDoUpdate({
        target: aliases.alias,
        set: { advisoryId: sql`excluded.advisory_id`, kind: sql`excluded.kind` },
      });
  }
}

/** Points each Source Record at its Advisory (ADR-0014), or at none if it is held back or skipped. */
async function linkSourceRecords(
  db: Database,
  merged: readonly MergedAdvisory[],
  idByDisplayId: ReadonlyMap<string, number>,
  current: ReadonlyMap<number, number | null>,
): Promise<void> {
  const wanted = new Map<number, number | null>([...current.keys()].map((id) => [id, null]));
  for (const advisory of merged) {
    const advisoryId = idByDisplayId.get(advisory.displayId) as number;
    for (const recordId of advisory.sourceRecordIds) wanted.set(recordId, advisoryId);
  }
  const byTarget = new Map<number | null, number[]>();
  for (const [recordId, advisoryId] of wanted) {
    if (current.get(recordId) === advisoryId) continue;
    const list = byTarget.get(advisoryId);
    if (list === undefined) byTarget.set(advisoryId, [recordId]);
    else list.push(recordId);
  }
  for (const [advisoryId, recordIds] of byTarget) {
    for (const slice of splitIntoBatches(recordIds, IDS_PER_STATEMENT)) {
      await db.update(sourceRecords).set({ advisoryId }).where(inArray(sourceRecords.id, slice));
    }
  }
}

async function saveMergeConflicts(
  db: Database,
  conflicts: readonly MergeConflict[],
  now: Date,
  scopeRecordIds: ReadonlySet<number>,
): Promise<void> {
  // The conflicts table stays small: read it whole, keep those naming a record in scope.
  const stored = (await db.select().from(mergeConflicts)).filter((c) =>
    (c.sourceRecordIds as number[]).some((id) => scopeRecordIds.has(id)),
  );
  const wanted = new Map(conflicts.map((c) => [c.key, c]));
  const removed = stored.filter((c) => !wanted.has(c.key)).map((c) => c.id);
  for (const slice of splitIntoBatches(removed, IDS_PER_STATEMENT)) {
    await db.delete(mergeConflicts).where(inArray(mergeConflicts.id, slice));
  }
  const storedByKey = new Map(stored.map((c) => [c.key, c]));
  for (const conflict of conflicts) {
    const values = {
      cveIds: conflict.cveIds,
      sharedAliases: conflict.sharedAliases,
      sourceRecordIds: conflict.sourceRecordIds,
      heldBackSourceRecordIds: conflict.heldBackSourceRecordIds,
    };
    const existing = storedByKey.get(conflict.key);
    if (existing === undefined) {
      await db
        .insert(mergeConflicts)
        .values({ key: conflict.key, ...values, firstDetectedAt: now, updatedAt: now })
        .onConflictDoUpdate({ target: mergeConflicts.key, set: { ...values, updatedAt: now } });
    } else if (
      !Bun.deepEquals(
        [
          existing.cveIds,
          existing.sharedAliases,
          existing.sourceRecordIds,
          existing.heldBackSourceRecordIds,
        ],
        [
          values.cveIds,
          values.sharedAliases,
          values.sourceRecordIds,
          values.heldBackSourceRecordIds,
        ],
      )
    ) {
      await db
        .update(mergeConflicts)
        .set({ ...values, updatedAt: now })
        .where(eq(mergeConflicts.id, existing.id));
    }
  }
}
