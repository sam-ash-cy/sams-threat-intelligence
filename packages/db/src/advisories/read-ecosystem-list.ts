import { osvEcosystemName } from "@sti/core";
import { sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { advisories } from "../schema.ts";

/**
 * Every package ecosystem the stored Advisories name, with how many name a
 * package in it and how many of those are Exploited, most Advisories first.
 * Only OSV's own spellings are kept, so each name works as `?ecosystem=`.
 * Reads every Advisory: the caller shares the answer between requests.
 */
export async function readEcosystemList(db: Database) {
  const packages = sql`(
    SELECT DISTINCT ${advisories.id} AS id,
      ${advisories.exploitedAt} IS NOT NULL AS exploited,
      e->'identifier'->>'ecosystem' AS ecosystem
    FROM ${advisories}, jsonb_array_elements(${advisories.affected}) AS e
    WHERE e->'identifier'->>'kind' = 'package'
  ) AS p`;
  const rows = await db
    .select({
      name: sql<string>`p.ecosystem`,
      advisoryCount: sql<number>`count(*)::int`,
      exploitedCount: sql<number>`(count(*) FILTER (WHERE p.exploited))::int`,
    })
    .from(packages)
    .groupBy(sql`p.ecosystem`)
    .orderBy(sql`count(*) DESC`, sql`p.ecosystem`);
  return rows.filter((r) => r.name !== null && osvEcosystemName(r.name) === r.name);
}

/** Whether any stored Advisory names a package in this ecosystem; for the page's `<head>`. */
export async function hasEcosystemAdvisories(db: Database, ecosystem: string): Promise<boolean> {
  const [row] = await db
    .select({ one: sql`1` })
    .from(advisories)
    .where(
      sql`${advisories.affected} @> ${JSON.stringify([{ identifier: { kind: "package", ecosystem } }])}::jsonb`,
    )
    .limit(1);
  return row !== undefined;
}
