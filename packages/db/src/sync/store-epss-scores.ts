import type { EpssScore } from "@sti/core";
import { sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { epssScores } from "../schema.ts";
import type { StoredRecordCounts } from "./store-source-records.ts";

/**
 * Keeps the latest EPSS score of each CVE (ADR-0044). Safe to repeat: the same
 * file changes nothing, and an older file never replaces a newer score. A score
 * needs no Advisory yet; it waits for one.
 */
export async function storeEpssScores(
  db: Database,
  scores: readonly EpssScore[],
): Promise<StoredRecordCounts> {
  // One statement cannot upsert the same row twice: keep the last of any repeats.
  const unique = [...new Map(scores.map((s) => [s.cveId, s])).values()];
  if (unique.length === 0) return { inserted: 0, updated: 0, unchanged: 0 };
  const rows = await db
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
    .returning({ inserted: sql<boolean>`(xmax = 0)` });
  const inserted = rows.filter((r) => r.inserted).length;
  const updated = rows.length - inserted;
  return { inserted, updated, unchanged: scores.length - inserted - updated };
}
