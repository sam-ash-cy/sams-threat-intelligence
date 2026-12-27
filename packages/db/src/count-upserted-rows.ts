import { sql } from "drizzle-orm";

/** `xmax = 0` is true for a row this statement inserted, false for one it updated. */
export const insertedFlag = sql<boolean>`(xmax = 0)`;

/** Of `total` rows sent to an upsert that returned `rows` with their `insertedFlag`: how many of each. */
export function countUpsertedRows(total: number, rows: readonly { inserted: boolean }[]) {
  const inserted = rows.filter((r) => r.inserted).length;
  const updated = rows.length - inserted;
  return { inserted, updated, unchanged: total - inserted - updated };
}
