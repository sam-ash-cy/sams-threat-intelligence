import {
  type AdvisoryFilter,
  type AdvisoryListItem,
  type AdvisoryListQuery,
  type AdvisorySummary,
  type CvssVersion,
  describeStatedVersions,
  type MatchTier,
  type PageCursor,
  parseAlias,
  parseSearchQuery,
  SEVERITIES,
  type Severity,
} from "@sti/core";
import { and, asc, eq, exists, gte, inArray, isNotNull, lte, or, type SQL, sql } from "drizzle-orm";
import { afterPageCursor } from "../after-page-cursor.ts";
import type { Database } from "../open-db.ts";
import {
  advisories,
  advisoryProducts,
  aliases,
  bulletins,
  categories,
  categoryParents,
  productCategories,
  products,
  sourceRecords,
  vendors,
  zeroDayLabels,
} from "../schema.ts";
import { advisoryFilterCondition, isZeroDay } from "./compile-advisory-filter.ts";

/** How many Advisories a list holds at one severity. */
export type SeverityCount = { severity: Severity; n: number };

/**
 * The latest Advisories matched to the Catalog, newest published first (or,
 * with `sort=exploited`, newest added to CISA KEV first, or with `sort=score`
 * highest CVSS score first), with the filters
 * and page cursor, the count over every page, and the count at each severity
 * with every filter but severity (the severity buttons' counts). Possible Matches
 * count only when asked for. The published order walks
 * `advisories_published_id_idx`, the score order `advisories_score_id_idx`.
 * With `counted: false` (a walk over every page, such as the CSV export) the
 * counts are skipped and come back as 0, and so are each Advisory's Bulletin
 * count and zero-day label (null), which only the website shows. `shareCounts` may hand back counts
 * already read for the same filters, such as an earlier page's: the count
 * reads every matching row, so it costs far more than the page.
 */
export async function readAdvisoryList(
  db: Database,
  query: AdvisoryListQuery,
  {
    counted: withCounts = true,
    shareCounts = (count) => count(),
  }: {
    counted?: boolean;
    shareCounts?: (count: () => Promise<SeverityCount[]>) => Promise<SeverityCount[]>;
  } = {},
): Promise<{
  items: AdvisoryListItem[];
  total: number;
  bySeverity: Record<Severity, number>;
  next: PageCursor | null;
}> {
  const tiers: MatchTier[] =
    query.possible === true ? ["exact", "name", "possible"] : ["exact", "name"];
  // An advisory-filter Category is its filter, over every Advisory, not only
  // those Matched to the Catalog; Product or Vendor still narrow it.
  // An ecosystem alone reads the same way, over every Advisory naming one of its packages.
  const ecosystemFilter: AdvisoryFilter | null =
    query.ecosystem === undefined ? null : { ecosystem: [query.ecosystem] };
  const filter =
    query.category === undefined ? ecosystemFilter : await readCategoryFilter(db, query.category);
  const conditions: (SQL | undefined)[] =
    filter === null
      ? [
          matchedToCatalog(db, {
            tiers,
            product: query.product,
            vendor: query.vendor,
            category: query.category,
          }),
        ]
      : [
          advisoryFilterCondition(db, filter),
          query.product === undefined && query.vendor === undefined
            ? undefined
            : matchedToCatalog(db, { tiers, product: query.product, vendor: query.vendor }),
        ];
  if (ecosystemFilter !== null && filter !== ecosystemFilter) {
    conditions.push(advisoryFilterCondition(db, ecosystemFilter));
  }
  if (query.ecosystem !== undefined && query.package !== undefined) {
    const named = [
      { identifier: { kind: "package", ecosystem: query.ecosystem, name: query.package } },
    ];
    conditions.push(sql`${advisories.affected} @> ${JSON.stringify(named)}::text::jsonb`);
  }
  if (query.exploited === true) conditions.push(isNotNull(advisories.exploitedAt));
  if (query.exploited === false) conditions.push(sql`${advisories.exploitedAt} IS NULL`);
  const byExploited = query.sort === "exploited";
  if (byExploited) conditions.push(isNotNull(advisories.exploitedAt));
  if (query.exploitedFrom !== undefined)
    conditions.push(gte(advisories.exploitedAt, query.exploitedFrom));
  if (query.zeroDay === true) conditions.push(isZeroDay(db));
  if (query.publishedFrom !== undefined)
    conditions.push(gte(advisories.publishedAt, query.publishedFrom));
  if (query.publishedTo !== undefined)
    conditions.push(lte(advisories.publishedAt, query.publishedTo));
  if (query.source !== undefined) {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(sourceRecords)
          .where(
            and(
              eq(sourceRecords.advisoryId, advisories.id),
              inArray(sourceRecords.sourceId, query.source),
            ),
          ),
      ),
    );
  }
  if (query.q !== undefined) {
    // The search's field filters (`kev:true cwe:89`) narrow the list; the words left match text or an Alias.
    const { text, filter: fields } = parseSearchQuery(query.q);
    if (fields !== null) conditions.push(advisoryFilterCondition(db, fields));
    const { q: _q, sort: _s, limit: _l, offset: _o, cursor: _c, possible: _p, ...filters } = query;
    const narrowed = fields !== null || Object.values(filters).some((v) => v !== undefined);
    if (narrowed && ONLY_EXCLUDED_WORDS.test(text)) {
      // On the list's own rows, not every Advisory: the other filters decide which are read.
      conditions.push(advisoryTextMatches(text, true));
    } else if (text !== "") {
      // One list of IDs, not `text OR alias`: Postgres cannot use the text index under an OR,
      // and reads the text of every Advisory instead (a minute on the full database).
      const byText = db
        .select({ id: advisories.id })
        .from(advisories)
        .where(advisoryTextMatches(text));
      const byAlias = db
        .select({ id: aliases.advisoryId })
        .from(aliases)
        .where(eq(aliases.alias, parseAlias(text).id));
      conditions.push(sql`${advisories.id} IN (${byText} UNION ALL ${byAlias})`);
    }
  }
  const unlessSeverity = and(...conditions);
  const where =
    query.severity === undefined
      ? unlessSeverity
      : and(unlessSeverity, inArray(advisories.severity, query.severity));
  // The cursor's value is the sort's own column: published, added to KEV, or the score.
  const byScore = query.sort === "score";
  const sortedOn = byScore
    ? advisories.cvssScore
    : byExploited
      ? advisories.exploitedAt
      : advisories.publishedAt;
  const cursorValue = (cursor: PageCursor) =>
    byScore ? (cursor.score ?? null) : cursor.publishedAt;
  const paged =
    query.cursor === undefined
      ? where
      : and(
          where,
          afterPageCursor(cursorValue(query.cursor), query.cursor.id, sortedOn, advisories.id),
        );

  const [rows, counted] = await Promise.all([
    db
      .select({
        id: advisories.id,
        displayId: advisories.displayId,
        title: advisories.title,
        severity: advisories.severity,
        cvssScore: advisories.cvssScore,
        cvssVersion: advisories.cvssVersion,
        publishedAt: advisories.publishedAt,
        exploitedAt: advisories.exploitedAt,
        affected: advisories.affected,
      })
      .from(advisories)
      .where(paged)
      .orderBy(sql`${sortedOn} DESC NULLS LAST`, sql`${advisories.id} DESC NULLS LAST`)
      .limit(query.limit + 1)
      .offset(query.offset ?? 0),
    withCounts
      ? shareCounts(() =>
          db
            .select({ severity: advisories.severity, n: sql<number>`count(*)::int` })
            .from(advisories)
            .where(unlessSeverity)
            .groupBy(advisories.severity)
            // A real Promise: Drizzle's query runs again each time its `then` is called.
            .execute(),
        )
      : [],
  ]);
  const bySeverity = Object.fromEntries(SEVERITIES.map((s) => [s, 0])) as Record<Severity, number>;
  for (const { severity, n } of counted) bySeverity[severity] = n;
  let total = 0;
  for (const s of query.severity ?? SEVERITIES) total += bySeverity[s];

  const page = rows.slice(0, query.limit);
  const ids = page.map((r) => r.id);
  const [productsByAdvisory, bulletinCounts, zeroDays] = await Promise.all([
    readMatchedProducts(db, ids, tiers),
    withCounts ? readBulletinCounts(db, ids) : new Map<number, number>(),
    withCounts ? readZeroDays(db, page) : new Map<number, AdvisoryListItem["zeroDay"]>(),
  ]);
  const last = page.at(-1);
  return {
    items: page.map((row) => ({
      id: row.displayId,
      title: row.title,
      severity: row.severity,
      cvssScore: row.cvssScore === null ? null : Number(row.cvssScore),
      cvssVersion: row.cvssVersion as CvssVersion | null,
      publishedAt: row.publishedAt,
      exploitedAt: row.exploitedAt,
      products: productsByAdvisory.get(row.id) ?? [],
      bulletinCount: bulletinCounts.get(row.id) ?? 0,
      fixStated: statesAFix(row.affected),
      zeroDay: zeroDays.get(row.id) ?? null,
    })),
    total,
    bySeverity,
    next:
      rows.length > query.limit && last !== undefined
        ? byScore
          ? {
              publishedAt: null,
              id: last.id,
              score: last.cvssScore === null ? null : Number(last.cvssScore),
            }
          : { publishedAt: byExploited ? last.exploitedAt : last.publishedAt, id: last.id }
        : null,
  };
}

/** An Advisory's words, as `advisories_text_search_idx` indexes them; queries must repeat it to use the index. */
export const advisoryTextVector = () =>
  sql`to_tsvector('english', ${advisories.title} || ' ' || ${advisories.description})`;

/**
 * The Advisory's title or description has these words (`websearch_to_tsquery` syntax).
 * A search for excluded words only (`-word`) matches nothing: it would match nearly every
 * Advisory and no index can answer it, which is when `querytree` says 'T'. When other
 * filters have `narrowed` the list, it takes those words out of it.
 */
export const advisoryTextMatches = (q: string, narrowed = false) => {
  const matches = sql`${advisoryTextVector()} @@ websearch_to_tsquery('english', ${q})`;
  return narrowed
    ? matches
    : sql`(querytree(websearch_to_tsquery('english', ${q})) <> 'T' AND ${matches})`;
};

/** Every word or quoted phrase of a search is excluded: `-php`, `-"block editor" -php`. */
const ONLY_EXCLUDED_WORDS = /^-(?:"[^"]*"|[^\s"]+)(?:\s+-(?:"[^"]*"|[^\s"]+))*$/;

/**
 * An Advisory has a Match at one of `tiers`, for one of `product` or a
 * Product of one of `vendor`, and in `category` when given; all apply to the
 * same Match.
 */
export function matchedToCatalog(
  db: Database,
  filter: {
    tiers: MatchTier[];
    product?: string[] | undefined;
    vendor?: string[] | undefined;
    category?: string | undefined;
  },
): SQL {
  const matchConditions: SQL[] = [
    eq(advisoryProducts.advisoryId, advisories.id),
    inArray(advisoryProducts.tier, filter.tiers),
  ];
  const chosen = productIdsChosen(db, filter);
  if (chosen !== undefined) matchConditions.push(inArray(advisoryProducts.productId, chosen));
  if (filter.category !== undefined) {
    matchConditions.push(
      inArray(advisoryProducts.productId, productIdsInCategory(filter.category)),
    );
  }
  return exists(
    db
      .select({ one: sql`1` })
      .from(advisoryProducts)
      .where(and(...matchConditions)),
  );
}

/**
 * The IDs of the Products named in `product` or made by a Vendor in
 * `vendor`, as a subquery; undefined when neither is given.
 */
export function productIdsChosen(
  db: Database,
  filter: { product?: string[] | undefined; vendor?: string[] | undefined },
) {
  const either: SQL[] = [];
  if (filter.product !== undefined) either.push(inArray(products.slug, filter.product));
  if (filter.vendor !== undefined) {
    either.push(
      inArray(
        products.vendorId,
        db.select({ id: vendors.id }).from(vendors).where(inArray(vendors.slug, filter.vendor)),
      ),
    );
  }
  if (either.length === 0) return undefined;
  return db
    .select({ id: products.id })
    .from(products)
    .where(or(...either));
}

/** The saved filter of an advisory-filter Category, or null for any other Category. */
export async function readCategoryFilter(
  db: Database,
  slug: string,
): Promise<AdvisoryFilter | null> {
  const [row] = await db
    .select({ filter: categories.filter })
    .from(categories)
    .where(and(eq(categories.slug, slug), eq(categories.kind, "advisory-filter")));
  return row?.filter ?? null;
}

/**
 * The IDs of a Category and every active Category under it, at any depth, as a subquery,
 * so a group such as Network Security covers what its sub-Categories hold.
 * UNION, not UNION ALL, so a loop in the tree still ends.
 */
export const categoryIdsUnder = (slug: string) =>
  sql`(WITH RECURSIVE under(id) AS (
    SELECT ${categories.id} FROM ${categories} WHERE ${categories.slug} = ${slug}
    UNION
    SELECT cp.child_id FROM ${categoryParents} cp
    JOIN under ON cp.parent_id = under.id
    JOIN ${categories} child ON child.id = cp.child_id AND child.active
  )
  SELECT id FROM under)`;

/** The IDs of the Products in a Category or any Category under it, as a subquery. */
export const productIdsInCategory = (slug: string) =>
  sql`(SELECT ${productCategories.productId} FROM ${productCategories}
  WHERE ${productCategories.categoryId} IN ${categoryIdsUnder(slug)})`;

const TIER_ORDER: Record<MatchTier, number> = { exact: 0, name: 1, possible: 2 };

/** Each Advisory's Matched Products at the given tiers, surest first, then by name. */
export async function readMatchedProducts(db: Database, advisoryIds: number[], tiers: MatchTier[]) {
  const byAdvisory = new Map<number, AdvisorySummary["products"]>();
  if (advisoryIds.length === 0) return byAdvisory;
  const rows = await db
    .select({
      advisoryId: advisoryProducts.advisoryId,
      slug: products.slug,
      name: products.name,
      tier: advisoryProducts.tier,
    })
    .from(advisoryProducts)
    .innerJoin(products, eq(products.id, advisoryProducts.productId))
    .where(
      and(inArray(advisoryProducts.advisoryId, advisoryIds), inArray(advisoryProducts.tier, tiers)),
    )
    .orderBy(asc(products.name));
  for (const { advisoryId, ...product } of rows) {
    const list = byAdvisory.get(advisoryId) ?? [];
    list.push(product);
    byAdvisory.set(advisoryId, list);
  }
  for (const list of byAdvisory.values())
    list.sort((a, b) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier]);
  return byAdvisory;
}

/**
 * How many Bulletins name an Alias of each Advisory, one link from several
 * feeds once: those its page lists.
 */
async function readBulletinCounts(
  db: Database,
  advisoryIds: number[],
): Promise<Map<number, number>> {
  if (advisoryIds.length === 0) return new Map();
  const rows = await db
    .select({
      advisoryId: aliases.advisoryId,
      n: sql<number>`count(distinct coalesce(nullif(${bulletins.linkKey}, ''), 'id:' || ${bulletins.id}))::int`,
    })
    .from(aliases)
    .innerJoin(bulletins, sql`${bulletins.aliases} @> ARRAY[${aliases.alias}]`)
    .where(inArray(aliases.advisoryId, advisoryIds))
    .groupBy(aliases.advisoryId);
  return new Map(rows.map((r) => [r.advisoryId, r.n]));
}

/** Some Source names a version that fixes one of its affected entries. */
function statesAFix(affected: unknown): boolean {
  if (!Array.isArray(affected)) return false;
  return affected.some(
    (entry: { sourceId?: unknown; versions?: unknown }) =>
      typeof entry?.sourceId === "string" &&
      describeStatedVersions(entry.sourceId, entry.versions, 1).fixed.length > 0,
  );
}

/** Each listed Advisory's zero-day label, found by display ID or any Alias. */
async function readZeroDays(
  db: Database,
  page: readonly { id: number; displayId: string }[],
): Promise<Map<number, AdvisoryListItem["zeroDay"]>> {
  const found = new Map<number, AdvisoryListItem["zeroDay"]>();
  if (page.length === 0) return found;
  const owner = new Map(page.map((r) => [r.displayId, r.id]));
  const aliasRows = await db
    .select({ alias: aliases.alias, advisoryId: aliases.advisoryId })
    .from(aliases)
    .where(
      inArray(
        aliases.advisoryId,
        page.map((r) => r.id),
      ),
    );
  for (const a of aliasRows) if (!owner.has(a.alias)) owner.set(a.alias, a.advisoryId);
  const labels = await db
    .select({
      id: zeroDayLabels.advisoryDisplayId,
      proofUrl: zeroDayLabels.proofUrl,
      statedBy: zeroDayLabels.statedBy,
      statedOn: zeroDayLabels.statedOn,
    })
    .from(zeroDayLabels)
    .where(inArray(zeroDayLabels.advisoryDisplayId, [...owner.keys()]));
  for (const { id, ...label } of labels) {
    const advisoryId = owner.get(id);
    if (advisoryId !== undefined && !found.has(advisoryId)) found.set(advisoryId, label);
  }
  return found;
}

/**
 * The Advisories most recently known to be exploited, matched to the Catalog,
 * by the date CISA KEV added them, newest first: the Exploited feed. Walks
 * `advisories_exploited_at_idx`.
 */
export async function readNewlyExploitedAdvisories(
  db: Database,
  limit: number,
): Promise<AdvisorySummary[]> {
  const tiers: MatchTier[] = ["exact", "name"];
  const rows = await db
    .select({
      id: advisories.id,
      displayId: advisories.displayId,
      title: advisories.title,
      severity: advisories.severity,
      cvssScore: advisories.cvssScore,
      cvssVersion: advisories.cvssVersion,
      publishedAt: advisories.publishedAt,
      exploitedAt: advisories.exploitedAt,
    })
    .from(advisories)
    .where(and(isNotNull(advisories.exploitedAt), matchedToCatalog(db, { tiers })))
    .orderBy(sql`${advisories.exploitedAt} DESC`, sql`${advisories.id} DESC`)
    .limit(limit);
  const productsByAdvisory = await readMatchedProducts(
    db,
    rows.map((r) => r.id),
    tiers,
  );
  return rows.map((row) => ({
    id: row.displayId,
    title: row.title,
    severity: row.severity,
    cvssScore: row.cvssScore === null ? null : Number(row.cvssScore),
    cvssVersion: row.cvssVersion as CvssVersion | null,
    publishedAt: row.publishedAt,
    exploitedAt: row.exploitedAt,
    products: productsByAdvisory.get(row.id) ?? [],
  }));
}
