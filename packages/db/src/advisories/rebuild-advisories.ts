import { type AdvisoryDraftReader, matchAdvisoryToProducts, mergeAdvisoryDrafts } from "@sti/core";
import { sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { readAdvisoryDrafts } from "./read-advisory-drafts.ts";
import { readCatalogMatchIndex } from "./read-catalog-match-index.ts";
import { readLatestKevCatalog } from "./read-latest-kev-catalog.ts";
import { type SavedMatchCounts, saveMatches, type WantedMatch } from "./save-matches.ts";
import { type SavedAdvisoryCounts, saveMergedAdvisories } from "./save-merged-advisories.ts";

/**
 * Rebuilds every Advisory and Match from the stored Source Records (ADR-0007,
 * ADR-0005, ADR-0026):
 *
 *   1. read each record of a Source that has a reader, as a checked draft;
 *   2. merge the drafts by Alias (pure, in `@sti/core`), Exploited only for
 *      CVEs in the latest KEV catalog list;
 *   3. match each Advisory to the Catalog's Products (pure, in `@sti/core`);
 *   4. write only the differences.
 *
 * It runs in one transaction, so a failure leaves the previous Advisories in
 * place, and under a transaction-scoped advisory lock, so two processes
 * (the server's schedule and `bun run rebuild-advisories`) never rebuild at
 * once. Running it twice in a row changes nothing the second time.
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

/** An arbitrary constant naming this lock: "STIA" in ASCII. */
const REBUILD_LOCK_KEY = 0x53544941;

export async function rebuildAdvisories(
  db: Database,
  input: { readonly readers: readonly AdvisoryDraftReader[]; readonly now: Date },
): Promise<RebuildSummary> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${REBUILD_LOCK_KEY})`);
    const read = await readAdvisoryDrafts(tx, input.readers);
    const exploitedCveIds = await readLatestKevCatalog(tx);
    const merged = mergeAdvisoryDrafts(read.drafts, { exploitedCveIds });
    const saved = await saveMergedAdvisories(tx, {
      advisories: merged.advisories,
      conflicts: merged.conflicts,
      currentAdvisoryIds: read.currentAdvisoryIds,
      frozenAdvisoryIds: read.frozenAdvisoryIds,
      now: input.now,
    });

    const index = await readCatalogMatchIndex(tx);
    const wanted: WantedMatch[] = [];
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
      for (const m of matches) wanted.push({ advisoryId, ...m });
    }
    // Frozen Advisories (linked to an unreadable record) keep their Matches as they are.
    const frozen = read.frozenAdvisoryIds;
    const matches = await saveMatches(
      tx,
      wanted.filter((m) => !frozen.has(m.advisoryId)),
      input.now,
      frozen,
    );

    return {
      records: read.counts.records,
      drafts: read.drafts.length,
      skipped: read.counts.skipped,
      unreadable: read.counts.unreadable,
      advisories: saved.counts,
      matches,
      conflicts: merged.conflicts.length,
    };
  });
}

/** One line for logs and the CLI. Counts only: never record content (ADR-0022). */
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
