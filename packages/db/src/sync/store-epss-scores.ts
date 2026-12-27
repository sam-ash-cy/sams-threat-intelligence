import type { EpssScore } from "@sti/core";
import { inArray, sql } from "drizzle-orm";
import { lockRebuild } from "../advisories/mark-records-pending.ts";
import { refreshAdvisoryEpss } from "../advisories/refresh-advisory-epss.ts";
import type { Database } from "../open-db.ts";
import { aliases, epssScores } from "../schema.ts";
import type { StoredRecordCounts } from "./store-source-records.ts";

/**
 * Keeps the latest EPSS score of each CVE. Safe to repeat: the same
 * file changes nothing, and an older file never replaces a newer score. A score
 * needs no Advisory yet; it waits for one. The Advisories of the scores that moved
 * get their new highest score in the same transaction. Most of a new daily file only
 * changes the date: that must not wait for a rebuild.
 */
export async function storeEpssScores(
  db: Database,
  scores: readonly EpssScore[],
): Promise<StoredRecordCounts> {
  // One statement cannot upsert the same row twice: keep the last of any repeats.
  const unique = [...new Map(scores.map((s) => [s.cveId, s])).values()];
  if (unique.length === 0) return { inserted: 0, updated: 0, unchanged: 0 };
  const rows = await db.transaction(async (tx) => {
    const changed = await upsertScores(tx, unique);
    const moved = changed.filter((r) => r.scoreMoved);
    if (moved.length > 0) {
      // After the upsert, so a waiting rebuild batch is held up only for the refresh.
      await lockRebuild(tx);
      const named = await tx
        .selectDistinct({ id: aliases.advisoryId })
        .from(aliases)
        .where(
          inArray(
            aliases.alias,
            moved.map((r) => r.cveId),
          ),
        );
      await refreshAdvisoryEpss(
        tx,
        named.map((r) => r.id),
      );
    }
    return changed;
  });
  const inserted = rows.filter((r) => r.inserted).length;
  const updated = rows.length - inserted;
  return { inserted, updated, unchanged: scores.length - inserted - updated };
}

/** The rows it inserted or changed. */
const upsertScores = (db: Database, unique: EpssScore[]) =>
  db
    .insert(epssScores)
    .values(unique)
    .onConflictDoUpdate({
      target: epssScores.cveId,
      set: {
        score: sql`excluded.score`,
        percentile: sql`excluded.percentile`,
        scoreDate: sql`excluded.score_date`,
        modelVersion: sql`excluded.model_version`,
      },
      setWhere: sql`excluded.score_date >= ${epssScores.scoreDate} AND
        (${epssScores.score}, ${epssScores.percentile}, ${epssScores.scoreDate}, ${epssScores.modelVersion})
        IS DISTINCT FROM
        (excluded.score, excluded.percentile, excluded.score_date, excluded.model_version)`,
    })
    // `xmax = 0` is true for a row this statement inserted, false for one it updated.
    .returning({
      cveId: epssScores.cveId,
      inserted: sql<boolean>`(xmax = 0)`,
      scoreMoved: sql<boolean>`(old.score IS DISTINCT FROM new.score)`,
    });
