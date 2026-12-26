import type { AdvisoryFilter } from "@sti/core";
import { and, eq, exists, gte, inArray, isNotNull, type SQL, sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import {
  advisories,
  advisoryWeaknesses,
  aliases,
  capecEntries,
  epssScores,
  zeroDayLabels,
} from "../schema.ts";

const ATTACK_VECTOR_LETTER = { network: "N", adjacent: "A", local: "L", physical: "P" } as const;

/**
 * The one place an Advisory filter becomes SQL: every clause must
 * hold, each list clause passes on any of its values, and every value is a
 * bound parameter. Each field reads an indexed column or a keyed lookup;
 * expressions repeat the ones in the schema's indexes so the planner uses them.
 * The filter is checked by `advisoryFilterSchema` at import, never here.
 */
export function advisoryFilterCondition(db: Database, filter: AdvisoryFilter): SQL {
  const clauses: SQL[] = [];
  const withWeakness = (cweIds: SQL) =>
    exists(
      db
        .select({ one: sql`1` })
        .from(advisoryWeaknesses)
        .where(
          and(
            eq(advisoryWeaknesses.advisoryId, advisories.id),
            inArray(advisoryWeaknesses.cweId, cweIds),
          ),
        ),
    );
  if (filter.cwe) {
    clauses.push(
      withWeakness(
        sql`(${sql.join(
          filter.cwe.map((n) => sql`${`CWE-${n}`}`),
          sql`, `,
        )})`,
      ),
    );
  }
  if (filter.capec) {
    // Through the CWEs MITRE relates to each attack pattern.
    const ids = filter.capec.map((n) => `CAPEC-${n}`);
    clauses.push(
      withWeakness(
        sql`(SELECT unnest(${capecEntries.cweIds}) FROM ${capecEntries} WHERE ${inArray(capecEntries.id, ids)})`,
      ),
    );
  }
  if (filter.severity) clauses.push(inArray(advisories.severity, filter.severity));
  if (filter.exploited) clauses.push(isNotNull(advisories.exploitedAt));
  if (filter.ransomwareUse) clauses.push(sql`${advisories.kevRansomwareUse}`);
  if (filter.epssAtLeast !== undefined) {
    // EPSS is keyed by CVE: found through any CVE Alias, as the Advisory page finds it.
    clauses.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(aliases)
          .innerJoin(epssScores, eq(epssScores.cveId, aliases.alias))
          .where(
            and(eq(aliases.advisoryId, advisories.id), gte(epssScores.score, filter.epssAtLeast)),
          ),
      ),
    );
  }
  if (filter.attackVector) {
    const letters = filter.attackVector.map((v) => ATTACK_VECTOR_LETTER[v]);
    clauses.push(
      inArray(sql`substring(${advisories.cvssVector} from '(?:^|/)AV:([NALP])')`, letters),
    );
  }
  if (filter.zeroDay) clauses.push(isZeroDay(db));
  if (filter.exploitReference) clauses.push(sql`${advisories.hasExploitReference}`);
  if (filter.maliciousPackage) {
    clauses.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(aliases)
          .where(and(eq(aliases.advisoryId, advisories.id), sql`${aliases.alias} LIKE 'MAL-%'`)),
      ),
    );
  }
  if (filter.ecosystem) {
    // shortcut: matches the exact OSV name, so `Debian:12` packages miss `Debian`; add a path query if suffixed ecosystems need filters.
    const containing = filter.ecosystem.map(
      (ecosystem) =>
        sql`${advisories.affected} @> ${JSON.stringify([{ identifier: { kind: "package", ecosystem } }])}::text::jsonb`,
    );
    clauses.push(sql`(${sql.join(containing, sql` OR `)})`);
  }
  if (filter.publishedWithinDays !== undefined) {
    clauses.push(
      sql`${advisories.publishedAt} >= now() - make_interval(days => ${filter.publishedWithinDays}::int)`,
    );
  }
  return and(...clauses) ?? sql`true`;
}

/**
 * The Admin labelled it zero-day, under its display ID or any Alias. Starts from the
 * few labels: asking each Advisory for its labels read every Advisory and took over 10 seconds.
 */
export function isZeroDay(db: Database): SQL {
  const byDisplayId = db
    .select({ id: advisories.id })
    .from(zeroDayLabels)
    .innerJoin(advisories, eq(advisories.displayId, zeroDayLabels.advisoryDisplayId));
  const byAlias = db
    .select({ id: aliases.advisoryId })
    .from(zeroDayLabels)
    .innerJoin(aliases, eq(aliases.alias, zeroDayLabels.advisoryDisplayId));
  return sql`${advisories.id} IN (${byDisplayId} UNION ALL ${byAlias})`;
}
