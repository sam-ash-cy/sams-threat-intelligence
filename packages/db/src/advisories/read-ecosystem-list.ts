import { ECOSYSTEM_PACKAGES_SHOWN, osvEcosystemName, SEVERITIES, type Severity } from "@sti/core";
import { type SQL, sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { advisories } from "../schema.ts";

/** Answered by the index on `affected`: few Advisories name a package, and reading them all is slow. */
const namesAPackage = sql`${advisories.affected} @> '[{"identifier":{"kind":"package"}}]'::jsonb`;

/** One row per Advisory and package it names: `p.id`, `p.exploited`, `p.severity`, `p.at`, `p.ecosystem`, `p.package`. */
const namedPackages = (where: SQL = namesAPackage) => sql`(
  SELECT DISTINCT ${advisories.id} AS id,
    ${advisories.exploitedAt} IS NOT NULL AS exploited,
    ${advisories.severity} AS severity,
    coalesce(${advisories.publishedAt}, ${advisories.firstSeenAt}) AS at,
    e->'identifier'->>'ecosystem' AS ecosystem,
    e->'identifier'->>'name' AS package
  FROM ${advisories}, jsonb_array_elements(${advisories.affected}) AS e
  WHERE e->'identifier'->>'kind' = 'package' AND ${where}
) AS p`;

/** Per severity, how many distinct Advisories in the group: an Advisory naming two packages counts once. */
const bySeverityColumns = Object.fromEntries(
  SEVERITIES.map((s) => [
    s,
    sql<number>`(count(DISTINCT p.id) FILTER (WHERE p.severity = ${s}))::int`,
  ]),
) as Record<Severity, SQL<number>>;

const bySeverityOf = (row: Record<Severity, number>) =>
  Object.fromEntries(SEVERITIES.map((s) => [s, row[s]])) as Record<Severity, number>;

/**
 * Every package ecosystem the stored Advisories name, with how many name a
 * package in it, how many of those are Exploited, how many packages, by severity
 * and the newest, most Advisories first. Only OSV's own spellings are kept, so
 * each name works as `?ecosystem=`. Reads every Advisory that names a package: the
 * caller shares the answer between requests.
 */
export async function readEcosystemList(db: Database) {
  const rows = await db
    .select({
      name: sql<string>`p.ecosystem`,
      advisoryCount: sql<number>`count(DISTINCT p.id)::int`,
      exploitedCount: sql<number>`(count(DISTINCT p.id) FILTER (WHERE p.exploited))::int`,
      packageCount: sql<number>`count(DISTINCT p.package)::int`,
      newestAt: sql<Date | null>`max(p.at)`.mapWith((v) => (v === null ? null : new Date(v))),
      ...bySeverityColumns,
    })
    .from(namedPackages())
    .groupBy(sql`p.ecosystem`)
    .orderBy(sql`count(DISTINCT p.id) DESC`, sql`p.ecosystem`);
  return rows
    .filter((r) => r.name !== null && osvEcosystemName(r.name) === r.name)
    .map((r) => ({
      name: r.name,
      advisoryCount: r.advisoryCount,
      exploitedCount: r.exploitedCount,
      packageCount: r.packageCount,
      newestAt: r.newestAt,
      bySeverity: bySeverityOf(r),
    }));
}

/**
 * The packages one ecosystem's Advisories name, the newest Advisory first, at most
 * `ECOSYSTEM_PACKAGES_SHOWN`, with how many there are in all.
 */
export async function readEcosystemPackages(db: Database, ecosystem: string) {
  const inEcosystem = sql`${advisories.affected} @> ${JSON.stringify([{ identifier: { kind: "package", ecosystem } }])}::text::jsonb
    AND e->'identifier'->>'ecosystem' = ${ecosystem}`;
  const [rows, [total]] = await Promise.all([
    db
      .select({
        name: sql<string>`p.package`,
        advisoryCount: sql<number>`count(DISTINCT p.id)::int`,
        newestAt: sql<Date | null>`max(p.at)`.mapWith((v) => (v === null ? null : new Date(v))),
        ...bySeverityColumns,
      })
      .from(namedPackages(inEcosystem))
      .where(sql`p.package IS NOT NULL`)
      .groupBy(sql`p.package`)
      .orderBy(sql`max(p.at) DESC NULLS LAST`, sql`p.package`)
      .limit(ECOSYSTEM_PACKAGES_SHOWN),
    db.select({ n: sql<number>`count(DISTINCT p.package)::int` }).from(namedPackages(inEcosystem)),
  ]);
  return {
    items: rows.map((r) => ({
      name: r.name,
      advisoryCount: r.advisoryCount,
      newestAt: r.newestAt,
      bySeverity: bySeverityOf(r),
    })),
    total: total?.n ?? 0,
  };
}

/** Whether any stored Advisory names a package in this ecosystem; for the page's `<head>`. */
export async function hasEcosystemAdvisories(db: Database, ecosystem: string): Promise<boolean> {
  const [row] = await db
    .select({ one: sql`1` })
    .from(advisories)
    .where(
      sql`${advisories.affected} @> ${JSON.stringify([{ identifier: { kind: "package", ecosystem } }])}::text::jsonb`,
    )
    .limit(1);
  return row !== undefined;
}
