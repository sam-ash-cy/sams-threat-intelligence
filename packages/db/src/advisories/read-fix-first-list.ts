import {
  type CvssVersion,
  FIX_FIRST_EPSS_THRESHOLD,
  FIX_FIRST_METHOD,
  FIX_FIRST_TIER_LABELS,
  type FixFirstItem,
  type FixFirstQuery,
  type FixFirstResponse,
  type FixFirstSignals,
  fixFirstReasons,
  fixFirstTier,
  type MatchTier,
} from "@sti/core";
import { and, desc, eq, inArray, not, type SQL, sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { advisories, advisorySsvc, aliases, epssScores } from "../schema.ts";
import { matchedToCatalog, readMatchedProducts } from "./read-advisory-list.ts";

const SURE: MatchTier[] = ["exact", "name"];

/**
 * "Fix this first" for a Category, some Products or some Vendors (ADR-0047):
 * exact and name Matches ranked in tiers, and apart from them the Advisories
 * with only possible Matches, ranked the same way. Read from stored data at
 * request time, so no score goes stale.
 */
export async function readFixFirstList(
  db: Database,
  query: FixFirstQuery,
): Promise<FixFirstResponse> {
  const scope = { product: query.product, vendor: query.vendor, category: query.category };
  const sure = matchedToCatalog(db, { ...scope, tiers: SURE });
  const [items, possible] = await Promise.all([
    rankAdvisories(db, sure, query.limit, SURE),
    rankAdvisories(
      db,
      and(matchedToCatalog(db, { ...scope, tiers: ["possible"] }), not(sure)) as SQL,
      query.limit,
      ["exact", "name", "possible"],
    ),
  ]);
  return { method: FIX_FIRST_METHOD, items, possible };
}

/**
 * The first `limit` Advisories meeting `where`, in Fix this first order. The
 * tier CASE is `fixFirstTier` in SQL, so the limit applies after ranking; the
 * DB test checks the two agree.
 */
async function rankAdvisories(
  db: Database,
  where: SQL,
  limit: number,
  chipTiers: MatchTier[],
): Promise<FixFirstItem[]> {
  // An Advisory has one CVE; if it ever has more, the highest score counts.
  const epss = sql<number | null>`(
    SELECT max(${epssScores.score}) FROM ${epssScores}
    INNER JOIN ${aliases} ON ${aliases.alias} = ${epssScores.cveId}
    WHERE ${aliases.advisoryId} = ${advisories.id})`;
  const candidates = db
    .select({
      id: advisories.id,
      displayId: advisories.displayId,
      title: advisories.title,
      severity: advisories.severity,
      cvssScore: advisories.cvssScore,
      cvssVersion: advisories.cvssVersion,
      cvssVector: advisories.cvssVector,
      publishedAt: advisories.publishedAt,
      exploitedAt: advisories.exploitedAt,
      kevRansomwareUse: advisories.kevRansomwareUse,
      hasExploitReference: advisories.hasExploitReference,
      ssvcExploitation: advisorySsvc.exploitation,
      ssvcAssessedAt: advisorySsvc.assessedAt,
      epss: epss.as("epss"),
    })
    .from(advisories)
    .leftJoin(advisorySsvc, eq(advisorySsvc.advisoryId, advisories.id))
    .where(where)
    .as("candidates");
  const c = candidates;
  const tier = sql`CASE
    WHEN ${c.exploitedAt} IS NOT NULL THEN 1
    WHEN ${c.ssvcExploitation} = 'active' THEN 2
    WHEN ${c.epss} >= ${FIX_FIRST_EPSS_THRESHOLD} OR ${c.ssvcExploitation} = 'poc' OR ${c.hasExploitReference} THEN 3
    WHEN ${c.cvssScore} >= 9 OR (${c.cvssScore} >= 7 AND ${c.cvssVector} ~ '(^|/)AV:N(/|$)') THEN 4
    ELSE 5 END`;
  const rows = await db
    .select()
    .from(candidates)
    .orderBy(
      tier,
      sql`${c.epss} DESC NULLS LAST`,
      sql`${c.cvssScore} DESC NULLS LAST`,
      sql`${c.publishedAt} DESC NULLS LAST`,
      desc(c.id),
    )
    .limit(limit);

  const ids = rows.map((r) => r.id);
  const [productsByAdvisory, epssById] = await Promise.all([
    readMatchedProducts(db, ids, chipTiers),
    readEpss(db, ids),
  ]);
  return rows.map((row) => {
    const cvssScore = row.cvssScore === null ? null : Number(row.cvssScore);
    const signals: FixFirstSignals = {
      exploitedAt: row.exploitedAt,
      knownRansomwareUse: row.kevRansomwareUse,
      ssvcExploitation: row.ssvcExploitation,
      ssvcAssessedAt: row.ssvcAssessedAt,
      epss: epssById.get(row.id) ?? null,
      hasExploitReference: row.hasExploitReference,
      severity: row.severity,
      cvssScore,
      cvssVector: row.cvssVector,
      publishedAt: row.publishedAt,
    };
    const t = fixFirstTier(signals);
    return {
      id: row.displayId,
      title: row.title,
      severity: row.severity,
      cvssScore,
      cvssVersion: row.cvssVersion as CvssVersion | null,
      publishedAt: row.publishedAt,
      exploitedAt: row.exploitedAt,
      products: productsByAdvisory.get(row.id) ?? [],
      tier: t,
      tierLabel: FIX_FIRST_TIER_LABELS[t - 1] ?? "Other",
      reasons: fixFirstReasons(signals),
    };
  });
}

/** Each Advisory's highest EPSS score and its day. */
async function readEpss(db: Database, advisoryIds: number[]) {
  const byId = new Map<number, { score: number; scoreDate: string }>();
  if (advisoryIds.length === 0) return byId;
  const rows = await db
    .select({
      advisoryId: aliases.advisoryId,
      score: epssScores.score,
      scoreDate: epssScores.scoreDate,
    })
    .from(aliases)
    .innerJoin(epssScores, eq(epssScores.cveId, aliases.alias))
    .where(inArray(aliases.advisoryId, advisoryIds))
    .orderBy(desc(epssScores.score));
  for (const { advisoryId, ...score } of rows)
    if (!byId.has(advisoryId)) byId.set(advisoryId, score);
  return byId;
}
