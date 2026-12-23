import type { Database } from "@sti/db";
import { registeredAdvisoryDraftReaders } from "@sti/sync";
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { apiErrorResponse, InvalidRequestError } from "./api/api-error-response.ts";
import { createApiRoutes } from "./api/create-api-routes.ts";
import type { RateLimitSettings } from "./api/limit-requests-per-ip.ts";
import { readCatalogOverview } from "./read-catalog-overview.ts";
import { builtWebsiteDir, serveWebsite } from "./serve-website.ts";

/**
 * Builds the web app with all its routes. It takes the database as a parameter
 * and never opens one itself, so tests pass a throwaway test database.
 *
 *   GET /api/catalog  each Category with its Products, as JSON
 *   GET /api/...      the public read API (ADR-0029), in api/create-api-routes.ts
 *   GET /health       "ok" when the server and database respond
 *   GET anything else the built website (ADR-0016), from `websiteDir`
 *
 * `rateLimit` caps /api requests per client IP; tests pass their own.
 * `syncIntervalMinutes` is the schedule's default, for /api/sources' freshness.
 */
export function createApp(
  db: Database,
  {
    websiteDir = builtWebsiteDir,
    rateLimit = { requestsPerMinute: 300 },
    syncIntervalMinutes = 60,
  }: { websiteDir?: string; rateLimit?: RateLimitSettings; syncIntervalMinutes?: number } = {},
) {
  const app = new Hono();

  // Strict security headers on every response (ADR-0022). The website loads
  // only its own scripts; Radix sets a few inline styles, so styles allow them.
  app.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'none'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        imgSrc: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
      },
    }),
  );

  app.get("/health", async (c) => {
    await readCatalogOverview(db);
    return c.text("ok");
  });

  app.route(
    "/api",
    createApiRoutes(db, registeredAdvisoryDraftReaders(), rateLimit, syncIntervalMinutes),
  );

  serveWebsite(app, websiteDir);

  const isApi = (path: string) => path === "/api" || path.startsWith("/api/");

  app.notFound((c) =>
    isApi(c.req.path) ? apiErrorResponse(c, 404, "not-found") : c.text("Not found", 404),
  );

  // Never send stack traces or internals to the browser (ADR-0022).
  app.onError((error, c) => {
    if (error instanceof InvalidRequestError) {
      return apiErrorResponse(c, 400, "invalid-request", error.fields);
    }
    console.error(error);
    return isApi(c.req.path)
      ? apiErrorResponse(c, 500, "internal-error")
      : c.text("Internal server error", 500);
  });

  return app;
}
