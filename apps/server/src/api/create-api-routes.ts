import {
  type AdvisoryDraftReader,
  advisoryIdSchema,
  advisoryListQuerySchema,
  advisoryListResponseSchema,
  advisoryPageResponseSchema,
  advisorySourceRecordsResponseSchema,
  bulletinListQuerySchema,
  bulletinListResponseSchema,
  categoryListResponseSchema,
  categoryPageResponseSchema,
  createProductFeedSource,
  encodePageCursor,
  endoflifeDateSource,
  FIX_FIRST_MAX_LIMIT,
  type FixFirstResponse,
  fixFirstQuerySchema,
  fixFirstResponseSchema,
  isSourceBehind,
  productListQuerySchema,
  productListResponseSchema,
  productPageResponseSchema,
  type SourceAttribution,
  searchQuerySchema,
  searchResponseSchema,
  slugSchema,
  sourceListResponseSchema,
  sourcesCoveringProduct,
  statsQuerySchema,
  statsResponseSchema,
  summarizeSourceFreshness,
  vendorListQuerySchema,
  vendorListResponseSchema,
  vendorPageResponseSchema,
} from "@sti/core";
import {
  attributionResponse,
  type Database,
  readAdvisoryList,
  readAdvisoryPage,
  readAdvisorySourceRecords,
  readBulletinList,
  readCategoryList,
  readCategoryPage,
  readFixFirstList,
  readProductList,
  readProductPage,
  readSourceHealth,
  readVendorList,
  readVendorPage,
  readWeeklyStats,
  searchCatalogAndAdvisories,
} from "@sti/db";
import { readSourcesToRun, registeredAdvisoryDraftReaders, registeredSources } from "@sti/sync";
import { type Context, Hono } from "hono";
import type { z } from "zod";
import { readCatalogOverview } from "../read-catalog-overview.ts";
import { apiErrorResponse, InvalidRequestError } from "./api-error-response.ts";
import { limitRequestsPerIp, type RateLimitSettings } from "./limit-requests-per-ip.ts";
import { shareRecentResults } from "./share-recent-results.ts";

/**
 * The public, read-only API the website calls (ADR-0029). Every query and
 * path value is checked against the contract in `@sti/core` before it
 * reaches a query, and every response is encoded through its schema, so
 * only the fields the contract lists leave the server.
 */
export function createApiRoutes(
  db: Database,
  readers: readonly AdvisoryDraftReader[],
  rateLimit: RateLimitSettings,
  /** The schedule's default minutes between Syncs; 0 when it is off (ADR-0008). */
  syncIntervalMinutes: number,
) {
  const api = new Hono();

  // Data changes only at a Sync, so a CDN may serve successes for a minute (ADR-0015).
  api.use(async (c, next) => {
    await next();
    c.header(
      "Cache-Control",
      c.res.status === 200 ? "public, max-age=60, stale-while-revalidate=300" : "no-store",
    );
  });
  api.use(limitRequestsPerIp(rateLimit));

  api.get("/catalog", async (c) => c.json({ categories: await readCatalogOverview(db) }));

  api.get("/advisories", async (c) => {
    const { items, next } = await readAdvisoryList(db, readQuery(c, advisoryListQuerySchema));
    return c.json(
      advisoryListResponseSchema.encode({
        items,
        nextCursor: next === null ? null : encodePageCursor(next),
      }),
    );
  });

  api.get("/advisories/:id", async (c) => {
    const page = await readAdvisoryPage(db, readParam(c, "id", advisoryIdSchema), {
      readers,
      attributionFor: await readAttributions(db),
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
  // scope is read once a minute at the largest limit and shared; `limit` only cuts it.
  const shareFixFirst = shareRecentResults<FixFirstResponse>(60_000, 1_000);
  api.get("/fix-first", async (c) => {
    const { limit, ...scope } = readQuery(c, fixFirstQuerySchema);
    const list = await shareFixFirst(JSON.stringify(scope), () =>
      readFixFirstList(db, { ...scope, limit: FIX_FIRST_MAX_LIMIT }),
    );
    return c.json(
      fixFirstResponseSchema.encode({
        ...list,
        items: list.items.slice(0, limit),
        possible: list.possible.slice(0, limit),
      }),
    );
  });

  api.get("/bulletins", async (c) => {
    const attributionFor = await readAttributions(db);
    const { items, next } = await readBulletinList(
      db,
      readQuery(c, bulletinListQuerySchema),
      (id) => attributionFor(id)?.name ?? id,
    );
    return c.json(
      bulletinListResponseSchema.encode({
        items,
        nextCursor: next === null ? null : encodePageCursor(next),
      }),
    );
  });

  api.get("/categories", async (c) =>
    c.json(categoryListResponseSchema.encode(await readCategoryList(db))),
  );

  api.get("/categories/:slug", async (c) => {
    const page = await readCategoryPage(db, readParam(c, "slug", slugSchema));
    return page === null ? notFound(c) : c.json(categoryPageResponseSchema.encode(page));
  });

  api.get("/products", async (c) => {
    const { slug } = readQuery(c, productListQuerySchema);
    return c.json(productListResponseSchema.encode(await readProductList(db, slug)));
  });

  api.get("/products/:slug", async (c) => {
    const page = await readProductPage(db, readParam(c, "slug", slugSchema));
    if (page === null) return notFound(c);
    // Only this Product's own feeds, not every feed in the Catalog. The Catalog
    // loader already refused any feed URL that would throw here.
    const sources = [
      ...registeredSources(),
      ...page.feeds.map((url) => createProductFeedSource({ productSlug: page.slug, url })),
    ];
    const health = await readSourceHealth(db);
    const healthById = new Map(health.map((h) => [h.sourceId, h]));
    const coverage = sourcesCoveringProduct(page, sources).map(({ source, matchesOn }) => {
      const h = healthById.get(source.id);
      return {
        sourceId: source.id,
        name: source.attribution.name,
        matchesOn,
        status: h?.status ?? null,
        lastAttemptAt: h?.lastAttemptAt ?? null,
        lastSuccessAt: h?.lastSuccessAt ?? null,
        lastError: h?.lastError ?? null,
      };
    });
    const { name, homepage, notice = null } = endoflifeDateSource.attribution;
    const lifecycleSource =
      page.lifecycle.length === 0 && page.releases.length === 0 ? null : { name, homepage, notice };
    return c.json(productPageResponseSchema.encode({ ...page, coverage, lifecycleSource }));
  });

  api.get("/vendors", async (c) => {
    const { slug } = readQuery(c, vendorListQuerySchema);
    return c.json(vendorListResponseSchema.encode(await readVendorList(db, slug)));
  });

  api.get("/vendors/:slug", async (c) => {
    const page = await readVendorPage(db, readParam(c, "slug", slugSchema));
    return page === null ? notFound(c) : c.json(vendorPageResponseSchema.encode(page));
  });

  api.get("/search", async (c) => {
    const { q } = readQuery(c, searchQuerySchema);
    return c.json(searchResponseSchema.encode(await searchCatalogAndAdvisories(db, q)));
  });

  api.get("/stats", async (c) =>
    c.json(
      statsResponseSchema.encode(
        await readWeeklyStats(db, readQuery(c, statsQuerySchema), new Date()),
      ),
    ),
  );

  api.get("/sources", async (c) => {
    const [health, toRun] = await Promise.all([readSourceHealth(db), readSourcesToRun(db)]);
    const sourceFor = (id: string) => toRun.find((s) => s.id === id);
    const termsFor = (id: string) => {
      const terms = sourceFor(id)?.terms;
      if (terms === undefined) return undefined;
      const { logos: _logos, ...shown } = terms;
      return shown;
    };
    // The same rule as the schedule: each Source's own interval, else the default.
    const intervalFor = (id: string) => {
      const source = sourceFor(id);
      if (source === undefined || syncIntervalMinutes === 0) return null;
      return source.syncIntervalMinutes ?? syncIntervalMinutes;
    };
    const now = new Date();
    const advisorySources = new Set(registeredAdvisoryDraftReaders().map((r) => r.sourceId));
    const items = health.map(({ sourceId, ...h }) => {
      const attribution = sourceFor(sourceId)?.attribution;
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
    // A retired Source never syncs again, so it must not hold the site "partial".
    const registered = items.filter((s) => sourceFor(s.id) !== undefined);
    return c.json(
      sourceListResponseSchema.encode({
        ...summarizeSourceFreshness(registered, now),
        items,
      }),
    );
  });

  return api;
}

const notFound = (c: Context) => apiErrorResponse(c, 404, "not-found");

function readQuery<T extends z.ZodType>(c: Context, schema: T): z.output<T> {
  const result = schema.safeParse(c.req.query());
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

/** Each Source's attribution, from our own Source definitions (ADR-0014), feeds included. */
async function readAttributions(db: Database) {
  const byId = new Map<string, SourceAttribution>(
    (await readSourcesToRun(db)).map((s) => [s.id, s.attribution]),
  );
  return (sourceId: string) => byId.get(sourceId);
}
