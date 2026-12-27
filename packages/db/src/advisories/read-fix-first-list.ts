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
  type Identifier,
  type MatchTier,
  matchKey,
  osvFixedVersions,
} from "@sti/core";
import {
  and,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  not,
  type SQL,
  type SQLWrapper,
  sql,
} from "drizzle-orm";
import type { Database } from "../open-db.ts";
import {
  advisories,
  advisoryEpss,
  advisoryProducts,
  advisorySsvc,
  aliases,
  attackVectorLetter,
  epssScores,
  identifiers,
} from "../schema.ts";
import { advisoryFilterCondition } from "./compile-advisory-filter.ts";
import { matchedToCatalog, readCategoryFilter, readMatchedProducts } from "./read-advisory-list.ts";

const SURE: MatchTier[] = ["exact", "name"];

/**
 * "Fix this first" for a Category, some Products or some Vendors:
 * exact and name Matches ranked in tiers, and apart from them the Advisories
 * with only possible Matches, ranked the same way. Read from stored data at
 * request time, so no score goes stale.
 *
 * An advisory-filter Category ranks the Advisories its filter passes that are
 * Matched to some Product in the Catalog: one Matched to nothing
 * has nothing to fix here. Product or Vendor still narrow it, and so do the
 * severity, exploited and published filters.
 */
export async function readFixFirstList(
  db: Database,
  query: FixFirstQuery,
): Promise<FixFirstResponse> {
  const filter = query.category === undefined ? null : await readCategoryFilter(db, query.category);
  const scope = {
    product: query.product,
    vendor: query.vendor,
    category: filter === null ? query.category : undefined,
  };
  const inFilter = and(
    filter === null ? undefined : advisoryFilterCondition(db, filter),
    query.severity === undefined ? undefined : inArray(advisories.severity, query.severity),
    query.exploited === undefined
      ? undefined
      : query.exploited
        ? isNotNull(advisories.exploitedAt)
        : isNull(advisories.exploitedAt),
    query.publishedFrom === undefined
      ? undefined
      : gte(advisories.publishedAt, query.publishedFrom),
    query.publishedTo === undefined ? undefined : lte(advisories.publishedAt, query.publishedTo),
  );
  const sure = matchedToCatalog(db, { ...scope, tiers: SURE });
  const [sureList, possibleList] = await Promise.all([
    rankAdvisories(db, and(inFilter, sure) as SQL, query.limit, query.offset ?? 0, SURE),
    rankAdvisories(
      db,
      and(inFilter, matchedToCatalog(db, { ...scope, tiers: ["possible"] }), not(sure)) as SQL,
      query.limit,
      query.possibleOffset ?? 0,
      ["exact", "name", "possible"],
    ),
  ]);
  return {
    method: FIX_FIRST_METHOD,
    items: sureList.items,
    total: sureList.total,
    tierCounts: sureList.tierCounts,
    possible: possibleList.items,
    possibleTotal: possibleList.total,
  };
}

/**
 * `limit` Advisories meeting `where` after the first `offset`, in Fix this first
 * order, with how many meet it in all and in each tier. The tier CASE is
 * `fixFirstTier` in SQL, so the limit applies after ranking; the DB test checks
 * the two agree.
 */
async function rankAdvisories(
  db: Database,
  where: SQL,
  limit: number,
  offset: number,
  chipTiers: MatchTier[],
): Promise<{ items: FixFirstItem[]; total: number; tierCounts: number[] }> {
  const tier = sql<number>`CASE
    WHEN ${advisories.exploitedAt} IS NOT NULL THEN 1
    WHEN ${advisorySsvc.exploitation} = 'active' THEN 2
    WHEN ${advisoryEpss.score} >= ${FIX_FIRST_EPSS_THRESHOLD} OR ${advisorySsvc.exploitation} = 'poc' OR ${advisories.hasExploitReference} THEN 3
    WHEN ${advisories.cvssScore} >= 9 OR (${advisories.cvssScore} >= 7 AND ${attackVectorLetter(advisories.cvssVector)} = 'N') THEN 4
    ELSE 5 END`;
  // Only what ranks: `advisories_counted_idx` holds every advisories column named here, so
  // ranking never reads the much larger table. What is shown is read below, for the page only.
  // Postgres works out a CTE used twice once, so the tiers are too.
  const candidates = db.$with("candidates").as(
    db
      .select({
        id: advisories.id,
        tier: tier.as("tier"),
        epss: advisoryEpss.score,
        cvssScore: advisories.cvssScore,
        publishedAt: advisories.publishedAt,
      })
      .from(advisories)
      .leftJoin(advisorySsvc, eq(advisorySsvc.advisoryId, advisories.id))
      .leftJoin(advisoryEpss, eq(advisoryEpss.advisoryId, advisories.id))
      .where(where),
  );
  const inOrder = (c: Record<"id" | "tier" | "epss" | "cvssScore" | "publishedAt", SQLWrapper>) => [
    sql`${c.tier}`,
    sql`${c.epss} DESC NULLS LAST`,
    sql`${c.cvssScore} DESC NULLS LAST`,
    sql`${c.publishedAt} DESC NULLS LAST`,
    desc(c.id),
  ];
  const counts = db
    .select({
      total: sql<number>`count(*)`.mapWith(Number).as("total"),
      // JSON, not an array: the Postgres driver gives an integer array as an Int32Array.
      byTier: sql<number[]>`json_build_array(${sql.join(
        FIX_FIRST_TIER_LABELS.map(
          (_, i) =>
            sql`count(*) FILTER (WHERE ${candidates.tier} = ${sql.raw(String(i + 1))})::int`,
        ),
        sql`, `,
      )})`.as("by_tier"),
    })
    .from(candidates)
    .as("counts");
  const page = db
    .select()
    .from(candidates)
    .orderBy(...inOrder(candidates))
    .limit(limit)
    .offset(offset)
    .as("page");
  // The counts come first, so a page past the end still has them.
  const ranked = await db
    .with(candidates)
    .select({ id: page.id, total: counts.total, tierCounts: counts.byTier })
    .from(counts)
    .leftJoin(page, sql`true`)
    .orderBy(...inOrder(page));
  const total = ranked[0]?.total ?? 0;
  const tierCounts = ranked[0]?.tierCounts ?? FIX_FIRST_TIER_LABELS.map(() => 0);

  const ids = ranked.flatMap((r) => (r.id === null ? [] : [r.id]));
  const [rowById, productsByAdvisory, epssById, packagesById] = await Promise.all([
    readShownAdvisories(db, ids),
    readMatchedProducts(db, ids, chipTiers),
    readEpss(db, ids),
    readMatchedPackages(db, ids, chipTiers),
  ]);
  const items = ids.flatMap((id) => {
    const row = rowById.get(id);
    // Deleted between the two reads.
    if (row === undefined) return [];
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
      osvFixedVersions: osvFixedVersions(row.affected, packagesById.get(row.id) ?? new Set()),
    };
    const t = fixFirstTier(signals);
    return [
      {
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
      },
    ];
  });
  return { items, total, tierCounts };
}

/** What the list shows of each Advisory, read only for the page's rows. */
async function readShownAdvisories(db: Database, advisoryIds: number[]) {
  const rows = await db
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
      affected: advisories.affected,
      ssvcExploitation: advisorySsvc.exploitation,
      ssvcAssessedAt: advisorySsvc.assessedAt,
    })
    .from(advisories)
    .leftJoin(advisorySsvc, eq(advisorySsvc.advisoryId, advisories.id))
    .where(inArray(advisories.id, advisoryIds));
  return new Map(rows.map((r) => [r.id, r]));
}

/** The `matchKey`s of the package Identifiers of each Advisory's Matched Products, at `tiers`. */
async function readMatchedPackages(db: Database, advisoryIds: number[], tiers: MatchTier[]) {
  const byId = new Map<number, Set<string>>();
  if (advisoryIds.length === 0) return byId;
  const rows = await db
    .select({ advisoryId: advisoryProducts.advisoryId, data: identifiers.data })
    .from(advisoryProducts)
    .innerJoin(identifiers, eq(identifiers.productId, advisoryProducts.productId))
    .where(
      and(
        inArray(advisoryProducts.advisoryId, advisoryIds),
        inArray(advisoryProducts.tier, tiers),
        eq(identifiers.kind, "package"),
      ),
    );
  for (const { advisoryId, data } of rows) {
    const keys = byId.get(advisoryId) ?? new Set<string>();
    // `data` is stored without its kind, as `readCatalogMatchIndex` reads it.
    keys.add(matchKey({ ...(data as object), kind: "package" } as Identifier));
    byId.set(advisoryId, keys);
  }
  return byId;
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
