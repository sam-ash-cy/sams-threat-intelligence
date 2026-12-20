import {
  type AdvisoryDraftReader,
  type ApiErrorCode,
  advisoryIdSchema,
  advisoryListQuerySchema,
  advisoryListResponseSchema,
  advisoryPageResponseSchema,
  advisorySourceRecordsResponseSchema,
  bulletinListQuerySchema,
  bulletinListResponseSchema,
  categoryListResponseSchema,
  categoryPageResponseSchema,
  encodePageCursor,
  productPageResponseSchema,
  type SourceAttribution,
  searchQuerySchema,
  searchResponseSchema,
  slugSchema,
  sourceListResponseSchema,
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
  readProductPage,
  readSourceHealth,
  searchCatalogAndAdvisories,
} from "@sti/db";
import { readSourcesToRun } from "@sti/sync";
import { type Context, Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { z } from "zod";

/**
 * The public, read-only API the website calls (ADR-0029). Every query and
 * path value is checked against the contract in `@sti/core` before it
 * reaches a query, and every response is encoded through its schema, so
 * only the fields the contract lists leave the server.
 */
export function createApiRoutes(db: Database, readers: readonly AdvisoryDraftReader[]) {
  const api = new Hono();

  // Data changes only at a Sync, so a CDN may serve successes for a minute (ADR-0015).
  api.use(async (c, next) => {
    await next();
    c.header(
      "Cache-Control",
      c.res.status === 200 ? "public, max-age=60, stale-while-revalidate=300" : "no-store",
    );
  });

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

  api.get("/products/:slug", async (c) => {
    const page = await readProductPage(db, readParam(c, "slug", slugSchema));
    return page === null ? notFound(c) : c.json(productPageResponseSchema.encode(page));
  });

  api.get("/search", async (c) => {
    const { q } = readQuery(c, searchQuerySchema);
    return c.json(searchResponseSchema.encode(await searchCatalogAndAdvisories(db, q)));
  });

  api.get("/sources", async (c) => {
    const [health, attributionFor] = await Promise.all([
      readSourceHealth(db),
      readAttributions(db),
    ]);
    return c.json(
      sourceListResponseSchema.encode({
        items: health.map(({ sourceId, ...h }) => {
          const attribution = attributionFor(sourceId);
          return {
            id: sourceId,
            ...h,
            attribution: attribution === undefined ? null : attributionResponse(attribution),
          };
        }),
      }),
    );
  });

  return api;
}

/** A query or path value that failed its schema; answered as a 400 by `apiErrorResponse`. */
export class InvalidRequestError extends Error {
  constructor(readonly fields: string[]) {
    super("Invalid request");
    this.name = "InvalidRequestError";
  }
}

/** The one error body of ADR-0029. Messages are fixed text, never the request's input. */
export function apiErrorResponse(
  c: Context,
  status: ContentfulStatusCode,
  code: ApiErrorCode,
  fields?: string[],
) {
  const message = {
    "invalid-request": "The request is not valid.",
    "not-found": "Not found.",
    "internal-error": "Internal server error.",
  }[code];
  c.header("Cache-Control", "no-store");
  return c.json({ error: { code, message, ...(fields === undefined ? {} : { fields }) } }, status);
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
