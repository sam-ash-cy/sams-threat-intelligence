import { eq, type SQL, sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { advisories, aliases } from "../schema.ts";

/**
 * The database IDs of the Advisory shown under `id` or holding it as an Alias, as a subquery.
 * Two index lookups joined by UNION ALL: an OR across a join to `aliases` made Postgres scan
 * every Advisory (over a second for an ID that names none).
 */
export function advisoryIdsNamed(db: Database, id: string): SQL {
  const byDisplayId = db
    .select({ id: advisories.id })
    .from(advisories)
    .where(eq(advisories.displayId, id));
  const byAlias = db.select({ id: aliases.advisoryId }).from(aliases).where(eq(aliases.alias, id));
  return sql`(${byDisplayId} UNION ALL ${byAlias})`;
}
