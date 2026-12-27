import { type MatchTier, STATS_WEEKS, type StatsQuery, type StatsResponse } from "@sti/core";
import { and, type Column, gt, inArray, lte, type SQL, sql } from "drizzle-orm";
import { advisoryFilterCondition } from "../advisories/compile-advisory-filter.ts";
import {
  matchedToCatalog,
  productIdsChosen,
  readCategoryFilter,
} from "../advisories/read-advisory-list.ts";
import { bulletinsInCategory } from "../bulletins/read-bulletin-list.ts";
import type { Database } from "../open-db.ts";
import { advisories, bulletins } from "../schema.ts";

const WEEK_MS = 7 * 24 * 3600 * 1000;

/**
 * The stat tiles' counts: 12 weeks of 7 days ending at `to`,
 * oldest first, for the whole Catalog, a Category or some Products.
 */
export async function readWeeklyStats(
  db: Database,
  query: StatsQuery,
  to: Date,
): Promise<StatsResponse> {
  const narrowed = {
    tiers: ["exact", "name"] as MatchTier[],
    product: query.product,
    vendor: query.vendor,
  };
  // As the Advisory list: a filter Category is its filter over every Advisory, Matched or not.
  const filter = query.category === undefined ? null : await readCategoryFilter(db, query.category);
  const inScope =
    filter === null
      ? matchedToCatalog(db, { ...narrowed, category: query.category })
      : and(
          advisoryFilterCondition(db, filter),
          query.product === undefined && query.vendor === undefined
            ? undefined
            : matchedToCatalog(db, narrowed),
        );
  const bulletinScope: SQL[] = [];
  const chosen = productIdsChosen(db, query);
  if (chosen !== undefined) bulletinScope.push(inArray(bulletins.productId, chosen));
  if (query.category !== undefined) {
    const inCategory = bulletinsInCategory(db, query.category);
    if (inCategory !== undefined) bulletinScope.push(inCategory);
  }

  const published = weeksAgo(advisories.publishedAt, to);
  const exploited = weeksAgo(advisories.exploitedAt, to);
  const posted = weeksAgo(bulletins.publishedAt, to);
  // Group by position: the week expression's parameters differ between SELECT and GROUP BY.
  const [publishedRows, exploitedRows, bulletinRows] = await Promise.all([
    db
      .select({
        week: published,
        all: sql<number>`count(*)::int`,
        critical: sql<number>`(count(*) filter (where ${advisories.severity} = 'critical'))::int`,
      })
      .from(advisories)
      .where(and(inWindow(advisories.publishedAt, to), inScope))
      .groupBy(sql`1`),
    db
      .select({ week: exploited, all: sql<number>`count(*)::int` })
      .from(advisories)
      .where(and(inWindow(advisories.exploitedAt, to), inScope))
      .groupBy(sql`1`),
    db
      .select({ week: posted, all: sql<number>`count(*)::int` })
      .from(bulletins)
      .where(and(inWindow(bulletins.publishedAt, to), ...bulletinScope))
      .groupBy(sql`1`),
  ]);
  return {
    to,
    newAdvisories: oldestFirst(publishedRows, (r) => r.all),
    critical: oldestFirst(publishedRows, (r) => r.critical),
    exploited: oldestFirst(exploitedRows, (r) => r.all),
    bulletins: oldestFirst(bulletinRows, (r) => r.all),
  };
}

/** After the start of the oldest week, up to and including `to`. */
const inWindow = (column: Column, to: Date) =>
  and(gt(column, new Date(to.getTime() - STATS_WEEKS * WEEK_MS)), lte(column, to));

/** 0 for the 7 days ending at `to`, 1 for the 7 before, and so on. */
const weeksAgo = (column: Column, to: Date) =>
  sql<number>`floor(extract(epoch from (${to.toISOString()}::timestamptz - ${column})) * 1000 / ${WEEK_MS})::int`;

function oldestFirst<R extends { week: number }>(rows: R[], count: (row: R) => number): number[] {
  const weeks = new Array<number>(STATS_WEEKS).fill(0);
  for (const row of rows) {
    // inWindow keeps every row's week in 0..11; a time exactly 7 days before `to` is week 1.
    weeks[STATS_WEEKS - 1 - row.week] = count(row);
  }
  return weeks;
}
