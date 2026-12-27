import {
  type AdvisoryFilter,
  describeAdvisoryFilter,
  parseAlias,
  parseSearchQuery,
  SEARCH_MATCHES_PER_GROUP,
  type SearchResponse,
} from "@sti/core";
import { and, asc, desc, eq, exists, ilike, inArray, or, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { advisoryFilterCondition } from "../advisories/compile-advisory-filter.ts";
import { advisoryTextMatches, advisoryTextVector } from "../advisories/read-advisory-list.ts";
import { readBulletinList } from "../bulletins/read-bulletin-list.ts";
import type { Database } from "../open-db.ts";
import {
  advisories,
  aliases,
  bulletins,
  categories,
  products,
  threatProfileAliases,
  threatProfiles,
  vendors,
} from "../schema.ts";

const LIMIT = SEARCH_MATCHES_PER_GROUP;
// shortcut: ranks only the newest 200 text matches, so an old best match for a common word can drop out; store a tsvector column if that is measured to matter.
const RANKED_POOL = 200;

/** `%`, `_` and `\` matched literally inside an ILIKE pattern. */
export const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&");

/** Names containing the text, those starting with it first (autocomplete), then by name. */
const byName = (name: PgColumn, text: string) => [
  sql`${name} ILIKE ${`${escapeLike(text)}%`} DESC`,
  asc(name),
];

/**
 * One search across everything: an Advisory by any Alias on top,
 * Advisories by words and the Advisory filter fields (compiled by the
 * same code as advisory-filter Categories), and Products, Vendors,
 * Categories, Bulletins and threat profiles by words. Every value is a
 * bound parameter. `feedOf` names each feed in our words.
 */
export async function searchEverything(
  db: Database,
  q: string,
  feedOf: Parameters<typeof readBulletinList>[2],
): Promise<SearchResponse> {
  const { text, filter } = parseSearchQuery(q);
  const contains = `%${escapeLike(text)}%`;
  const none = Promise.resolve([]);
  const productWhere = or(ilike(products.name, contains), ilike(products.slug, contains));
  const vendorWhere = or(ilike(vendors.name, contains), ilike(vendors.slug, contains));
  const profileWhere = or(
    ilike(threatProfiles.name, contains),
    ilike(threatProfiles.externalId, escapeLike(text)),
    exists(
      db
        .select({ one: sql`1` })
        .from(threatProfileAliases)
        .where(
          and(
            eq(threatProfileAliases.profileId, threatProfiles.id),
            ilike(threatProfileAliases.alias, contains),
          ),
        ),
    ),
  );
  // The counts run alongside the rows, not after them: counting the word matches of a
  // common phrase takes as long as finding them. One statement, so a search holds at most
  // one connection more than its row reads.
  const countsRead = countMatches(db, {
    productWhere,
    vendorWhere,
    profileWhere,
    text,
    // Every Advisory the group's rows are drawn from, not only those Matched to the Catalog.
    advisoryWhere:
      text === "" && filter === null ? null : and(...advisorySearchConditions(db, text, filter)),
  });
  const rowsRead = Promise.all([
    text === "" ? none : findAdvisoryByAlias(db, text, filter),
    text === "" && filter === null ? none : searchAdvisories(db, text, filter),
    text === ""
      ? none
      : db
          .select({ slug: products.slug, name: products.name })
          .from(products)
          .where(productWhere)
          .orderBy(...byName(products.name, text))
          .limit(LIMIT),
    text === ""
      ? none
      : db
          .select({ slug: vendors.slug, name: vendors.name })
          .from(vendors)
          .where(vendorWhere)
          .orderBy(...byName(vendors.name, text))
          .limit(LIMIT),
    searchCategories(db, text, filter?.cwe ?? []),
    text === "" ? null : readBulletinList(db, { q: text, limit: LIMIT }, feedOf),
    text === ""
      ? none
      : db
          .select({
            kind: threatProfiles.kind,
            sourceId: threatProfiles.sourceId,
            externalId: threatProfiles.externalId,
            name: threatProfiles.name,
          })
          .from(threatProfiles)
          .where(profileWhere)
          .orderBy(...byName(threatProfiles.name, text), asc(threatProfiles.id))
          .limit(LIMIT),
  ]);

  const [
    [idHit, advisoryRows, productRows, vendorRows, categoryRows, bulletinList, profileRows],
    { advisories: advisoryCount, ...counts },
  ] = await Promise.all([rowsRead, countsRead]);
  const found = [...idHit, ...advisoryRows.filter((a) => a.id !== idHit[0]?.id)];
  // Only a CWE ID: its weakness Category opens at once.
  const onlyOneCwe = text === "" && filter?.cwe?.length === 1 && Object.keys(filter).length === 1;
  const weaknessCategory = onlyOneCwe ? categoryRows[0] : undefined;
  return {
    idMatch:
      idHit[0] !== undefined && filter === null
        ? { kind: "advisory", id: idHit[0].id }
        : weaknessCategory?.weakness
          ? { kind: "category", slug: weaknessCategory.slug }
          : null,
    filter: filter === null ? null : describeAdvisoryFilter(filter),
    advisories: found.slice(0, LIMIT),
    products: productRows,
    vendors: vendorRows,
    categories: categoryRows.map(({ slug, name }) => ({ slug, name })),
    bulletins: bulletinList?.items ?? [],
    threatProfiles: profileRows,
    counts: {
      ...counts,
      advisories: Math.max(advisoryCount, found.length),
      categories: categoryRows.length,
    },
  };
}

/**
 * How many match in each group with more than one page, counted as their own lists
 * count them, in one statement. No text counts nothing; no text and no filter counts no
 * Advisory.
 */
async function countMatches(
  db: Database,
  where: {
    productWhere: SQL | undefined;
    vendorWhere: SQL | undefined;
    profileWhere: SQL | undefined;
    advisoryWhere: SQL | undefined | null;
    text: string;
  },
) {
  const none = { products: 0, vendors: 0, bulletins: 0, threatProfiles: 0 };
  if (where.text === "" && where.advisoryWhere === null) return { ...none, advisories: 0 };
  const n = sql`count(*)`;
  const advisoryCountSql =
    where.advisoryWhere === null
      ? sql`0`
      : sql`(${db.select({ n }).from(advisories).where(where.advisoryWhere)})`;
  if (where.text === "") {
    const [row] = await db
      .select({ advisories: sql<number>`${advisoryCountSql}::int` })
      .from(sql`(SELECT 1) AS one`);
    return { ...none, advisories: row?.advisories ?? 0 };
  }
  const [row] = await db
    .select({
      advisories: sql<number>`${advisoryCountSql}::int`,
      products: sql<number>`(${db.select({ n }).from(products).where(where.productWhere)})::int`,
      vendors: sql<number>`(${db.select({ n }).from(vendors).where(where.vendorWhere)})::int`,
      threatProfiles: sql<number>`(${db.select({ n }).from(threatProfiles).where(where.profileWhere)})::int`,
      // One item from several feeds (the same link key) counts once, as the News list shows it.
      bulletins: sql<number>`(${db
        .select({
          n: sql`count(distinct case when ${bulletins.linkKey} = '' then 'id:' || ${bulletins.id} else ${bulletins.linkKey} end)`,
        })
        .from(bulletins)
        .where(
          sql`to_tsvector('english', ${bulletins.title}) @@ websearch_to_tsquery('english', ${where.text})`,
        )})::int`,
    })
    .from(sql`(SELECT 1) AS one`);
  return {
    advisories: row?.advisories ?? 0,
    products: row?.products ?? 0,
    vendors: row?.vendors ?? 0,
    threatProfiles: row?.threatProfiles ?? 0,
    bulletins: row?.bulletins ?? 0,
  };
}

const advisoryColumns = {
  id: advisories.displayId,
  title: advisories.title,
  severity: advisories.severity,
};

/** The Advisory with this display ID or Alias that passes the filter, as a list of zero or one. */
function findAdvisoryByAlias(db: Database, text: string, filter: AdvisoryFilter | null) {
  const id = parseAlias(text).id;
  // Two index lookups joined by UNION ALL: an OR across a join to `aliases` made Postgres
  // scan every Advisory (over a second for a word that is no ID).
  const byDisplayId = db
    .select({ id: advisories.id })
    .from(advisories)
    .where(eq(advisories.displayId, id));
  const byAlias = db.select({ id: aliases.advisoryId }).from(aliases).where(eq(aliases.alias, id));
  return db
    .select(advisoryColumns)
    .from(advisories)
    .where(
      and(
        sql`${advisories.id} IN (${byDisplayId} UNION ALL ${byAlias})`,
        filter === null ? undefined : advisoryFilterCondition(db, filter),
      ),
    )
    .limit(1);
}

/**
 * Every Advisory, not only Matched ones: the filter's newest when there are
 * no words, else the newest word matches ranked by `ts_rank`.
 */
const advisorySearchConditions = (
  db: Database,
  text: string,
  filter: AdvisoryFilter | null,
): (SQL | undefined)[] => [
  filter === null ? undefined : advisoryFilterCondition(db, filter),
  text === "" ? undefined : advisoryTextMatches(text, filter !== null),
];

function searchAdvisories(db: Database, text: string, filter: AdvisoryFilter | null) {
  const conditions = advisorySearchConditions(db, text, filter);
  const newest = [
    sql`${advisories.publishedAt} DESC NULLS LAST`,
    sql`${advisories.id} DESC NULLS LAST`,
  ];
  if (text === "") {
    return db
      .select(advisoryColumns)
      .from(advisories)
      .where(and(...conditions))
      .orderBy(...newest)
      .limit(LIMIT + 1);
  }
  // `+ interval '0 seconds'` keeps the date index out: walking it reads the text of each
  // Advisory in date order until enough match (seconds for a word in a few thousand), where
  // the text index finds every match at once and sorting them is quick.
  const pool = db
    .select({ id: advisories.id })
    .from(advisories)
    .where(and(...conditions))
    .orderBy(
      sql`${advisories.publishedAt} + interval '0 seconds' DESC NULLS LAST`,
      sql`${advisories.id} DESC NULLS LAST`,
    )
    .limit(RANKED_POOL);
  return db
    .select(advisoryColumns)
    .from(advisories)
    .where(inArray(advisories.id, pool))
    .orderBy(
      desc(sql`ts_rank(${advisoryTextVector()}, websearch_to_tsquery('english', ${text}))`),
      ...newest,
    )
    .limit(LIMIT + 1);
}

/**
 * Active Categories: the advisory-filter Categories whose filter names one
 * of `cwes`, fewest CWEs first, then those whose name or slug has the words.
 */
async function searchCategories(db: Database, text: string, cwes: number[]) {
  const weakness =
    cwes.length === 0
      ? []
      : await db
          .select({ slug: categories.slug, name: categories.name })
          .from(categories)
          .where(
            and(
              eq(categories.active, true),
              eq(categories.kind, "advisory-filter"),
              or(
                ...cwes.map(
                  (n) => sql`${categories.filter} @> ${JSON.stringify({ cwe: [n] })}::text::jsonb`,
                ),
              ),
            ),
          )
          .orderBy(sql`jsonb_array_length(${categories.filter}->'cwe')`, asc(categories.name))
          .limit(LIMIT);
  const named =
    text === ""
      ? []
      : await db
          .select({ slug: categories.slug, name: categories.name })
          .from(categories)
          .where(
            and(
              eq(categories.active, true),
              or(
                ilike(categories.name, `%${escapeLike(text)}%`),
                ilike(categories.slug, `%${escapeLike(text)}%`),
              ),
            ),
          )
          .orderBy(...byName(categories.name, text))
          .limit(LIMIT);
  const seen = new Set(weakness.map((c) => c.slug));
  return [
    ...weakness.map((c) => ({ ...c, weakness: true })),
    ...named.filter((c) => !seen.has(c.slug)).map((c) => ({ ...c, weakness: false })),
  ].slice(0, LIMIT);
}
