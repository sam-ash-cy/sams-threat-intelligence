import type { WeaknessCatalogEntry } from "@sti/core";
import { sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { capecEntries, cweEntries } from "../schema.ts";
import type { StoredRecordCounts } from "./store-source-records.ts";

/**
 * Keeps MITRE's CWE and CAPEC entries (ADR-0044), one row each, written over
 * when MITRE changes one. Safe to repeat: the same file changes nothing.
 * Entries MITRE drops stay, as an Advisory may still name them.
 */
export async function storeWeaknessCatalog(
  db: Database,
  entries: readonly WeaknessCatalogEntry[],
): Promise<StoredRecordCounts> {
  // One statement cannot upsert the same row twice: keep the last of any repeats.
  const unique = [...new Map(entries.map((e) => [e.id, e])).values()];
  const cwes = unique.filter((e) => e.id.startsWith("CWE-"));
  const capecs = unique.filter((e) => e.id.startsWith("CAPEC-"));
  const rows = [];
  if (cwes.length > 0) {
    rows.push(
      ...(await db
        .insert(cweEntries)
        .values(cwes.map(({ id, name, description }) => ({ id, name, description })))
        .onConflictDoUpdate({
          target: cweEntries.id,
          set: {
            name: sql`excluded.name`,
            description: sql`excluded.description`,
            updatedAt: sql`now()`,
          },
          setWhere: sql`(${cweEntries.name}, ${cweEntries.description}) IS DISTINCT FROM (excluded.name, excluded.description)`,
        })
        // `xmax = 0` is true for a row this statement inserted, false for one it updated.
        .returning({ inserted: sql<boolean>`(xmax = 0)` })),
    );
  }
  if (capecs.length > 0) {
    rows.push(
      ...(await db
        .insert(capecEntries)
        .values(capecs)
        .onConflictDoUpdate({
          target: capecEntries.id,
          set: {
            name: sql`excluded.name`,
            description: sql`excluded.description`,
            cweIds: sql`excluded.cwe_ids`,
            updatedAt: sql`now()`,
          },
          setWhere: sql`(${capecEntries.name}, ${capecEntries.description}, ${capecEntries.cweIds})
            IS DISTINCT FROM (excluded.name, excluded.description, excluded.cwe_ids)`,
        })
        .returning({ inserted: sql<boolean>`(xmax = 0)` })),
    );
  }
  const inserted = rows.filter((r) => r.inserted).length;
  const updated = rows.length - inserted;
  return { inserted, updated, unchanged: entries.length - inserted - updated };
}
