import {
  ADVISORY_CSV_MAX_ROWS,
  type AdvisoryDraftReader,
  type AdvisoryFilter,
  type AdvisoryListItem,
  advisoriesToCsv,
  advisoryIdSchema,
  advisoryListQuerySchema,
  advisoryListResponseSchema,
  advisoryPageResponseSchema,
  advisorySourceRecordsResponseSchema,
  type BulletinSummary,
  bulletinListQuerySchema,
  bulletinListResponseSchema,
  categoryListResponseSchema,
  categoryPageResponseSchema,
  createProductFeedSource,
  type EcosystemPackagesResponse,
  ecosystemListResponseSchema,
  ecosystemPackagesResponseSchema,
  encodePageCursor,
  endoflifeDateSource,
  FIX_FIRST_MAX_LIMIT,
  type FixFirstResponse,
  fixFirstQuerySchema,
  fixFirstResponseSchema,
  HOUR_MS,
  isSourceBehind,
  newsPublishersResponseSchema,
  osvEcosystemNameSchema,
  PUBLISHER_KINDS,
  productFixesQuerySchema,
  productFixesResponseSchema,
  productListQuerySchema,
  productListResponseSchema,
  productPageResponseSchema,
  type Source,
  searchQuerySchema,
  searchResponseSchema,
  shownNewsExcerpt,
  slugSchema,
  sourceIdSchema,
  sourceListResponseSchema,
  sourcesCoveringProduct,
  statsQuerySchema,
  statsResponseSchema,
  summarizeSourceFreshness,
  threatProfileExternalIdSchema,
  threatProfileListQuerySchema,
  threatProfileListResponseSchema,
  threatProfilePageResponseSchema,
  type VendorPageResponse,
  vendorListQuerySchema,
  vendorListResponseSchema,
  vendorPageResponseSchema,
} from "@sti/core";
import {
  attributionResponse,
  countAdvisories,
  type Database,
  hasEcosystemAdvisories,
  readAdvisoryList,
  readAdvisoryPage,
  readAdvisorySourceRecords,
  readBulletinList,
  readCategoryList,
  readCategoryPage,
  readEcosystemList,
  readEcosystemPackages,
  readFixFirstList,
  readProductFixes,
  readProductList,
  readProductPage,
  readSourceHealth,
  readSourceIdsWithBulletins,
  readThreatProfileList,
  readThreatProfilePage,
  readVendorList,
  readVendorPage,
  readWeeklyStats,
  type SeverityCount,
  schema,
  searchEverything,
} from "@sti/db";
import { readSourcesToRun, registeredAdvisoryDraftReaders, registeredSources } from "@sti/sync";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { z } from "zod";
import { judgeSyncHealth } from "../check-sync-health.ts";
import { readCatalogOverview } from "../read-catalog-overview.ts";
import { apiErrorResponse, InvalidRequestError } from "./api-error-response.ts";
import { limitRequestsPerIp, type RateLimitSettings } from "./limit-requests-per-ip.ts";
import { shareRecentResults } from "./share-recent-results.ts";

/** The Breaking strip shows official and vendor items this recent. */
const BREAKING_HOURS = 24;

/**
 * The public, read-only API the website calls. Every query and
 * path value is checked against the contract in `@sti/core` before it
 * reaches a query, and every response is encoded through its schema, so
 * only the fields the contract lists leave the server.
 */
/** CSV exports one IP may start in a minute. */
export const CSV_EXPORTS_PER_MINUTE = 5;
/**
 * Searches and Fix this first lists one IP may read in a minute, together: each may rank
 * very many Advisories. A page asks for one, and a search runs only on Enter, so a person
 * would have to open one a second for a whole minute to reach it.
 */
export const RANKED_READS_PER_MINUTE = 60;
/**
 * The lists that take many slugs also answer a POST with the same fields as a form body: a
 * long Following list does not fit in a URL. It reads only, like the GET.
 */
const GET_OR_POST = ["GET", "POST"];
/** Room for the most followed Products, at far more than a slug's usual length. */
const MAX_LIST_BODY_BYTES = 1024 * 1024;
/** Rows read per query while walking an export; larger than a list page, so fewer queries. */
const CSV_PAGE_ROWS = 1_000;

/** Where the ranked block holding row `offset` starts. */
const blockStart = (offset: number) =>
  Math.floor(offset / FIX_FIRST_MAX_LIMIT) * FIX_FIRST_MAX_LIMIT;

export function createApiRoutes(
  db: Database,
  readers: readonly AdvisoryDraftReader[],
  rateLimit: RateLimitSettings,
  /** The schedule's default minutes between Syncs; 0 when it is off. */
  syncIntervalMinutes: number,
) {
  const api = new Hono();

  // Data changes only at a Sync, so a CDN may serve successes for a minute.
  api.use(async (c, next) => {
    await next();
    c.header(
      "Cache-Control",
      c.res.status === 200 ? "public, max-age=60, stale-while-revalidate=300" : "no-store",
    );
  });
  api.use(limitRequestsPerIp(db, rateLimit));

  const limitRankedReads = limitRequestsPerIp(
    db,
    { ...rateLimit, requestsPerMinute: RANKED_READS_PER_MINUTE },
    "ranked",
  );
  api.use("/search", limitRankedReads);
  api.use("/fix-first", limitRankedReads);
  // One export does the work of several list pages, so it has its own, lower limit.
  api.use(
    "/advisories.csv",
    limitRequestsPerIp(db, { ...rateLimit, requestsPerMinute: CSV_EXPORTS_PER_MINUTE }, "csv"),
  );
  // After every per-IP limit: it can replace the request, which loses the client's address.
  api.use(
    bodyLimit({
      maxSize: MAX_LIST_BODY_BYTES,
      onError: (c) => apiErrorResponse(c, 400, "invalid-request"),
    }),
  );

  api.get("/catalog", async (c) => c.json({ categories: await readCatalogOverview(db) }));

  // Every registered Source and Catalog feed by ID. News, search, Advisory and Status pages
  // all need it, and it changes only when an Admin edits a feed.
  const shareSourcesById = shareRecentResults<ReadonlyMap<string, Source>>(60_000, 1);
  const readSourcesById = () =>
    shareSourcesById(
      "all",
      async () => new Map((await readSourcesToRun(db)).map((s) => [s.id, s])),
    );
  /** Each Source's attribution, from our own Source definitions, feeds included. */
  const readAttributions = async () => {
    const sources = await readSourcesById();
    return (sourceId: string) => sources.get(sourceId)?.attribution;
  };

  // The severity counts read every matching row: one read a minute per set of filters serves
  // every page of that list (the next pages ask with the same filters) and every client.
  // Never an older one: the rows are read afresh, and the last page number comes from the total.
  const shareSeverityCounts = shareRecentResults<SeverityCount[]>(60_000, 1_000, Date.now, 0);
  api.on(GET_OR_POST, "/advisories", async (c) => {
    const query = await readListQuery(c, advisoryListQuerySchema);
    const {
      cursor: _cursor,
      limit: _limit,
      offset: _offset,
      severity: _severity,
      ...filters
    } = query;
    const { items, total, bySeverity, next } = await readAdvisoryList(db, query, {
      shareCounts: (count) => shareSeverityCounts(shareKey(filters), count),
    });
    return c.json(
      advisoryListResponseSchema.encode({
        items,
        total,
        bySeverity,
        nextCursor: next === null ? null : encodePageCursor(next),
      }),
    );
  });

  // Every page of the same list, walked by cursor, up to the cap; the list's own sort and filters.
  api.on(GET_OR_POST, "/advisories.csv", async (c) => {
    const query = await readListQuery(c, advisoryListQuerySchema);
    const items: AdvisoryListItem[] = [];
    let cursor = query.cursor;
    while (items.length < ADVISORY_CSV_MAX_ROWS) {
      const page = await readAdvisoryList(
        db,
        {
          ...query,
          cursor,
          // The cursor walks on from the last chunk; an offset would skip rows in every chunk.
          offset: cursor === query.cursor ? query.offset : undefined,
          limit: Math.min(CSV_PAGE_ROWS, ADVISORY_CSV_MAX_ROWS - items.length),
        },
        { counted: false },
      );
      items.push(...page.items);
      if (page.next === null) break;
      cursor = page.next;
    }
    c.header("Content-Type", "text/csv; charset=utf-8");
    c.header("Content-Disposition", 'attachment; filename="advisories.csv"');
    return c.body(advisoriesToCsv(items));
  });

  api.get("/advisories/:id", async (c) => {
    const page = await readAdvisoryPage(db, readParam(c, "id", advisoryIdSchema), {
      readers,
      attributionFor: await readAttributions(),
    });
    return page === null ? notFound(c) : c.json(advisoryPageResponseSchema.encode(page));
  });

  api.get("/advisories/:id/source-records", async (c) => {
    const records = await readAdvisorySourceRecords(db, readParam(c, "id", advisoryIdSchema));
    return records === null
      ? notFound(c)
      : c.json(advisorySourceRecordsResponseSchema.encode(records));
  });

  // Ranking a large Category reads every Advisory in it (about 2 s for 150,000), so each
  // scope is ranked once a minute in blocks of the largest page, and every page, preview and
  // CSV export inside a block is cut from it.
  const shareFixFirst = shareRecentResults<FixFirstResponse>(60_000, 1_000);
  api.on(GET_OR_POST, "/fix-first", async (c) => {
    const query = await readListQuery(c, fixFirstQuerySchema);
    const { limit, offset = 0, possibleOffset = 0 } = query;
    const at = blockStart(offset);
    const possibleAt = blockStart(possibleOffset);
    const fits =
      offset - at + limit <= FIX_FIRST_MAX_LIMIT &&
      possibleOffset - possibleAt + limit <= FIX_FIRST_MAX_LIMIT;
    const read = fits
      ? { ...query, limit: FIX_FIRST_MAX_LIMIT, offset: at, possibleOffset: possibleAt }
      : query;
    const list = await shareFixFirst(shareKey(read), () => readFixFirstList(db, read));
    return c.json(
      fixFirstResponseSchema.encode(
        fits
          ? {
              ...list,
              items: list.items.slice(offset - at, offset - at + limit),
              possible: list.possible.slice(
                possibleOffset - possibleAt,
                possibleOffset - possibleAt + limit,
              ),
            }
          : list,
      ),
    );
  });

  /** Each feed's name and publisher kind, and its Bulletins with only the excerpt their terms allow. */
  const readFeedSources = async () => {
    const sources = await readSourcesById();
    return {
      sources,
      feedOf: (id: string) => ({
        name: sources.get(id)?.attribution.name ?? id,
        publisherKind: sources.get(id)?.publisherKind ?? null,
      }),
      // Every feed's item shows only the excerpt its feed's terms allow, Product feeds'
      // too; a feed whose terms are not written gets title and link only.
      shown: (items: BulletinSummary[]) =>
        items.map((b) => ({
          ...b,
          summary: shownNewsExcerpt(b.summary, sources.get(b.source.id)?.terms),
        })),
    };
  };

  // Counting a list reads every matching Bulletin: one count a minute per set of filters
  // serves every page of it. Never an older one, as for the Advisories.
  const shareBulletinCount = shareRecentResults<number>(60_000, 1_000, Date.now, 0);
  api.on(GET_OR_POST, "/bulletins", async (c) => {
    const { sources, feedOf, shown } = await readFeedSources();
    const query = await readListQuery(c, bulletinListQuerySchema);
    const breaking =
      query.breaking === undefined
        ? undefined
        : {
            sourceIds: [...sources.values()]
              .filter((s) => s.publisherKind === "official" || s.publisherKind === "vendor")
              .map((s) => s.id),
            since: new Date(Date.now() - BREAKING_HOURS * HOUR_MS),
          };
    const fromSources =
      query.publisher === undefined
        ? undefined
        : [...sources.values()]
            .filter((s) => s.publisherKind != null && query.publisher?.includes(s.publisherKind))
            .map((s) => s.id);
    const { cursor: _cursor, limit: _limit, offset: _offset, ...filters } = query;
    const { items, total, next } = await readBulletinList(
      db,
      query,
      feedOf,
      breaking,
      fromSources,
      (count) => shareBulletinCount(shareKey(filters), count),
    );
    return c.json(
      bulletinListResponseSchema.encode({
        items: shown(items),
        total,
        nextCursor: next === null ? null : encodePageCursor(next),
      }),
    );
  });

  api.get("/bulletins/publishers", async (c) => {
    const [sources, ids] = await Promise.all([readSourcesById(), readSourceIdsWithBulletins(db)]);
    const kinds = new Set(ids.map((id) => sources.get(id)?.publisherKind));
    return c.json(
      newsPublishersResponseSchema.encode({ items: PUBLISHER_KINDS.filter((k) => kinds.has(k)) }),
    );
  });

  // The header menu reads this on every page, and a Category page shows the same count, so
  // each filter's Advisories are counted once a minute.
  const shareCount = shareRecentResults<number>(60_000, 1_000);
  const countPassing = (filter: AdvisoryFilter) =>
    shareCount(JSON.stringify(filter), () => countAdvisories(db, filter));
  const shareCategories = shareRecentResults<string>(60_000, 1);
  api.get("/categories", async (c) =>
    jsonText(
      c,
      await shareCategories("all", async () =>
        JSON.stringify(categoryListResponseSchema.encode(await readCategoryList(db, countPassing))),
      ),
    ),
  );

  // Counting every Advisory's packages takes a moment; ecosystems change slowly.
  const shareEcosystems = shareRecentResults<string>(10 * 60_000, 1);
  api.get("/ecosystems", async (c) =>
    jsonText(
      c,
      await shareEcosystems("all", async () =>
        JSON.stringify(ecosystemListResponseSchema.encode({ items: await readEcosystemList(db) })),
      ),
    ),
  );

  const sharePackages = shareRecentResults<EcosystemPackagesResponse>(10 * 60_000, 50);
  api.get("/ecosystems/:name/packages", async (c) => {
    const name = readParam(c, "name", osvEcosystemNameSchema);
    if (!(await hasEcosystemAdvisories(db, name))) return notFound(c);
    return c.json(
      ecosystemPackagesResponseSchema.encode(
        await sharePackages(name, () => readEcosystemPackages(db, name)),
      ),
    );
  });

  api.get("/categories/:slug", async (c) => {
    const page = await readCategoryPage(db, readParam(c, "slug", slugSchema), countPassing);
    return page === null ? notFound(c) : c.json(categoryPageResponseSchema.encode(page));
  });

  // The full lists count every matched Advisory; a minute old is fresh enough to share.
  const shareProducts = shareRecentResults<string>(60_000, 1);
  api.on(GET_OR_POST, "/products", async (c) => {
    const { slug } = await readListQuery(c, productListQuerySchema);
    if (slug !== undefined) {
      return c.json(productListResponseSchema.encode(await readProductList(db, slug)));
    }
    return jsonText(
      c,
      await shareProducts("all", async () => {
        const [list, vendorCount] = await Promise.all([
          readProductList(db, undefined),
          db.$count(schema.vendors),
        ]);
        return JSON.stringify(productListResponseSchema.encode({ ...list, vendorCount }));
      }),
    );
  });

  api.get("/products/:slug", async (c) => {
    const slug = readParam(c, "slug", slugSchema);
    const [page, coveringSourcesOf] = await Promise.all([
      readProductPage(db, slug),
      readCoverage(db),
    ]);
    if (page === null) return notFound(c);
    const coverage = coveringSourcesOf(page).map(({ source, matchesOn, health }) => ({
      sourceId: source.id,
      name: source.attribution.name,
      matchesOn,
      status: health?.status ?? null,
      lastAttemptAt: health?.lastAttemptAt ?? null,
      lastSuccessAt: health?.lastSuccessAt ?? null,
      lastError: health?.lastError ?? null,
    }));
    const { name, homepage, notice = null } = endoflifeDateSource.attribution;
    const lifecycleSource =
      page.lifecycle.length === 0 && page.releases.length === 0 ? null : { name, homepage, notice };
    return c.json(productPageResponseSchema.encode({ ...page, coverage, lifecycleSource }));
  });

  api.get("/products/:slug/fixes", async (c) => {
    const attributionFor = await readAttributions();
    const page = await readProductFixes(
      db,
      readParam(c, "slug", slugSchema),
      readQuery(c, productFixesQuerySchema),
      { readers, nameOf: (id) => attributionFor(id)?.name ?? id },
    );
    if (page === null) return notFound(c);
    return c.json(
      productFixesResponseSchema.encode({
        items: page.items,
        total: page.total,
        nextCursor: page.next === null ? null : encodePageCursor(page.next),
      }),
    );
  });

  const shareVendors = shareRecentResults<string>(60_000, 1);
  api.on(GET_OR_POST, "/vendors", async (c) => {
    const { slug } = await readListQuery(c, vendorListQuerySchema);
    if (slug !== undefined) {
      return c.json(vendorListResponseSchema.encode(await readVendorList(db, slug)));
    }
    return jsonText(
      c,
      await shareVendors("all", async () => {
        const [list, productCount] = await Promise.all([
          readVendorList(db, undefined),
          db.$count(schema.products),
        ]);
        return JSON.stringify(vendorListResponseSchema.encode({ ...list, productCount }));
      }),
    );
  });

  api.get("/vendors/:slug", async (c) => {
    const slug = readParam(c, "slug", slugSchema);
    const [page, coveringSourcesOf] = await Promise.all([
      readVendorPage(db, slug),
      readCoverage(db),
    ]);
    if (page === null) return notFound(c);
    return c.json(
      vendorPageResponseSchema.encode({
        ...page,
        coverage: summarizeVendorCoverage(page.products, coveringSourcesOf),
      }),
    );
  });

  api.get("/threat-profiles", async (c) =>
    c.json(
      threatProfileListResponseSchema.encode(
        await readThreatProfileList(db, readQuery(c, threatProfileListQuerySchema)),
      ),
    ),
  );

  api.get("/threat-profiles/:sourceId/:externalId", async (c) => {
    const sourceId = readParam(c, "sourceId", sourceIdSchema);
    const page = await readThreatProfilePage(
      db,
      sourceId,
      readParam(c, "externalId", threatProfileExternalIdSchema),
    );
    if (page === null) return notFound(c);
    const attribution = (await readAttributions())(sourceId);
    return c.json(
      threatProfilePageResponseSchema.encode({
        ...page,
        attribution: attribution === undefined ? null : attributionResponse(attribution),
      }),
    );
  });

  api.get("/search", async (c) => {
    const { q } = readQuery(c, searchQuerySchema);
    const feeds = await readFeedSources();
    const found = await searchEverything(db, q, feeds.feedOf);
    return c.json(
      searchResponseSchema.encode({ ...found, bulletins: feeds.shown(found.bulletins) }),
    );
  });

  // Four counts over twelve weeks of Advisories and Bulletins, the same for everyone who asks.
  const shareStats = shareRecentResults<string>(60_000, 1_000);
  api.on(GET_OR_POST, "/stats", async (c) => {
    const query = await readListQuery(c, statsQuerySchema);
    return jsonText(
      c,
      await shareStats(shareKey(query), async () =>
        JSON.stringify(statsResponseSchema.encode(await readWeeklyStats(db, query, new Date()))),
      ),
    );
  });

  // The header's freshness mark reads this on every page.
  const shareSourceList = shareRecentResults<string>(60_000, 1);
  api.get("/sources", async (c) =>
    jsonText(c, await shareSourceList("all", async () => JSON.stringify(await readSourceList()))),
  );

  async function readSourceList() {
    const [health, sources] = await Promise.all([readSourceHealth(db), readSourcesById()]);
    const termsFor = (id: string) => {
      const terms = sources.get(id)?.terms;
      if (terms === undefined) return undefined;
      const { logos: _logos, ...shown } = terms;
      return shown;
    };
    // The same rule as the schedule: each Source's own interval, else the default.
    const intervalFor = (id: string) => {
      const source = sources.get(id);
      if (source === undefined || syncIntervalMinutes === 0) return null;
      return source.syncIntervalMinutes ?? syncIntervalMinutes;
    };
    const now = new Date();
    const advisorySources = new Set(registeredAdvisoryDraftReaders().map((r) => r.sourceId));
    const items = health.map(({ sourceId, ...h }) => {
      const attribution = sources.get(sourceId)?.attribution;
      return {
        id: sourceId,
        ...h,
        reportsAdvisories: advisorySources.has(sourceId),
        attribution: attribution === undefined ? null : attributionResponse(attribution),
        terms: termsFor(sourceId) ?? null,
        syncIntervalMinutes: intervalFor(sourceId),
        behind:
          attribution !== undefined &&
          isSourceBehind({ ...h, syncIntervalMinutes: intervalFor(sourceId) }, now),
      };
    });
    // Neither a dead news feed nor a retired Source may hold the site "partial": see `checkSyncHealth`.
    const shipped = new Set(registeredSources().map((s) => s.id));
    const registered = items.filter((s) => shipped.has(s.id));
    const { healthy } = judgeSyncHealth(registered, now);
    return sourceListResponseSchema.encode({
      ...summarizeSourceFreshness(registered, now),
      healthy,
      items,
    });
  }

  return api;
}

/** A JSON answer already written as text, so a shared one is not written again per request. */
const jsonText = (c: Context, text: string) =>
  c.body(text, 200, { "Content-Type": "application/json" });

const notFound = (c: Context) => apiErrorResponse(c, 404, "not-found");

/** A short key for a query, since one can hold thousands of slugs. */
const shareKey = (query: object) =>
  new Bun.CryptoHasher("sha256").update(JSON.stringify(query)).digest("base64");

/** The query of a `GET_OR_POST` route: from the URL, or from a POST's form body. */
const readListQuery = async <T extends z.ZodType>(c: Context, schema: T): Promise<z.output<T>> =>
  c.req.method === "POST"
    ? parseQuery(Object.fromEntries(new URLSearchParams(await c.req.text())), schema)
    : readQuery(c, schema);

const readQuery = <T extends z.ZodType>(c: Context, schema: T): z.output<T> =>
  parseQuery(c.req.query(), schema);

function parseQuery<T extends z.ZodType>(
  query: Record<string, string | undefined>,
  schema: T,
): z.output<T> {
  const result = schema.safeParse(query);
  if (!result.success) throw new InvalidRequestError(fieldsOf(result.error));
  return result.data;
}

function readParam<T extends z.ZodType>(c: Context, name: string, schema: T): z.output<T> {
  const result = schema.safeParse(c.req.param(name));
  if (!result.success) throw new InvalidRequestError([name]);
  return result.data;
}

const fieldsOf = (error: z.ZodError) => [
  ...new Set(error.issues.map((i) => String(i.path[0] ?? "query"))),
];

/**
 * The Sources that cover a Product, each with its Sync health. Only
 * that Product's own feeds, not every feed in the Catalog. The Catalog loader
 * already refused any feed URL that would throw here.
 */
async function readCoverage(db: Database) {
  const healthById = new Map((await readSourceHealth(db)).map((h) => [h.sourceId, h]));
  const registered = registeredSources();
  return (product: Parameters<typeof sourcesCoveringProduct>[0] & { slug: string }) => {
    const feeds = product.feeds.map((url) =>
      createProductFeedSource({ productSlug: product.slug, url }),
    );
    return sourcesCoveringProduct(product, [...registered, ...feeds]).map((covering) => ({
      ...covering,
      health: healthById.get(covering.source.id),
    }));
  };
}

/** Each Source that covers any of a Vendor's Products, and the Products none working covers. */
function summarizeVendorCoverage(
  products: NonNullable<Awaited<ReturnType<typeof readVendorPage>>>["products"],
  coveringSourcesOf: Awaited<ReturnType<typeof readCoverage>>,
) {
  const sources = new Map<string, VendorPageResponse["coverage"]["sources"][number]>();
  const uncoveredProducts: string[] = [];
  for (const product of products) {
    // endoflife.date gives support dates, never Advisories, so it covers nothing by itself.
    const reporting = coveringSourcesOf(product).filter(
      (c) => c.source.id !== endoflifeDateSource.id,
    );
    if (!reporting.some((c) => c.health?.status === "working")) {
      uncoveredProducts.push(product.slug);
    }
    for (const { source, matchesOn, health } of reporting) {
      const counted = sources.get(source.id);
      if (counted) counted.productCount += 1;
      else {
        sources.set(source.id, {
          sourceId: source.id,
          name: source.attribution.name,
          feedUrl: product.feeds.find((url) => matchesOn.includes(url)) ?? null,
          status: health?.status ?? null,
          productCount: 1,
        });
      }
    }
  }
  return { uncoveredProducts, sources: [...sources.values()] };
}
