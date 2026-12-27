import { inArray, sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { advisoryEpss, aliases, epssScores } from "../schema.ts";
import { splitIntoBatches } from "../split-into-batches.ts";

const IDS_PER_STATEMENT = 5_000;

/**
 * Makes `advisory_epss` hold the highest EPSS score among each of these
 * Advisories' Aliases, writing only the rows that differ. Whatever changes a
 * score or an Alias calls it in the same transaction, holding the rebuild lock,
 * so a Sync and a rebuild running together cannot miss each other's change.
 */
export async function refreshAdvisoryEpss(
  tx: Database,
  advisoryIds: Iterable<number>,
): Promise<void> {
  for (const ids of splitIntoBatches([...new Set(advisoryIds)], IDS_PER_STATEMENT)) {
    await tx.execute(sql`
      WITH highest AS (
        SELECT ${aliases.advisoryId} AS advisory_id, max(${epssScores.score}) AS score
        FROM ${aliases}
        JOIN ${epssScores} ON ${epssScores.cveId} = ${aliases.alias}
        WHERE ${inArray(aliases.advisoryId, ids)}
        GROUP BY 1
      ), without_score AS (
        DELETE FROM ${advisoryEpss}
        WHERE ${inArray(advisoryEpss.advisoryId, ids)}
          AND ${advisoryEpss.advisoryId} NOT IN (SELECT advisory_id FROM highest)
      )
      INSERT INTO ${advisoryEpss} (advisory_id, score)
      SELECT advisory_id, score FROM highest
      ON CONFLICT (advisory_id) DO UPDATE SET score = excluded.score
      WHERE ${advisoryEpss.score} <> excluded.score`);
  }
}
