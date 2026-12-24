import type { Database } from "@sti/db";
import { registeredAdvisoryDraftReaders } from "@sti/sync";
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { type AdminSettings, createAdminRoutes } from "./admin/create-admin-routes.ts";
import { apiErrorResponse, InvalidRequestError } from "./api/api-error-response.ts";
import { createApiRoutes } from "./api/create-api-routes.ts";
import { createSuggestionRoutes } from "./api/create-suggestion-routes.ts";
import { limitRequestsPerIp, type RateLimitSettings } from "./api/limit-requests-per-ip.ts";
import { checkSyncHealth } from "./check-sync-health.ts";
import { readCatalogOverview } from "./read-catalog-overview.ts";
import { addSearchEngineRoutes } from "./seo/add-search-engine-routes.ts";
import type { SearchEngineSettings } from "./seo/render-page-head.ts";
import { builtWebsiteDir, serveWebsite } from "./serve-website.ts";

/**
 * Builds the web app with all its routes. It takes the database as a parameter
 * and never opens one itself, so tests pass a throwaway test database.
 *
 *   /api/admin/...    the Admin login and Admin-only API, in admin/create-admin-routes.ts
 *   POST /api/suggestions  a Visitor's Suggestion, in api/create-suggestion-routes.ts
 *   GET /api/catalog  each Category with its Products, as JSON
 *   GET /api/...      the public read API (ADR-0029), in api/create-api-routes.ts
 *   GET /health       "ok" when the server and database respond
 *   GET /health/sync  503 when a Source has failed for a day or the data is stale (ADR-0055)
 *   GET /robots.txt, /sitemap.xml, /sitemaps/...  for search engines (ADR-0050)
 *   GET anything else the built website (ADR-0016), from `websiteDir`
 *
 * `rateLimit` caps /api requests per client IP; tests pass their own.
 * `syncIntervalMinutes` is the schedule's default, for /api/sources' freshness.
 * `admin` holds the Admin's password hash; with none, the Admin login refuses everyone.
 * `searchEngines` is the launch switch and public address; indexing is off by default.
 */
export function createApp(
  db: Database,
  {
    websiteDir = builtWebsiteDir,
    rateLimit = { requestsPerMinute: 300 },
    syncIntervalMinutes = 60,
    admin = {},
    searchEngines = { siteUrl: "http://localhost:3000", indexing: false },
  }: {
    websiteDir?: string;
    rateLimit?: RateLimitSettings;
    syncIntervalMinutes?: number;
    admin?: AdminSettings;
    searchEngines?: SearchEngineSettings;
  } = {},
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

  // Before the launch nothing is indexed; the API and Admin pages never are (ADR-0050).
  app.use(async (c, next) => {
    await next();
    const path = c.req.path;
    const always = path === "/api" || path.startsWith("/api/") || /^\/admin(\/|$)/.test(path);
    if (!searchEngines.indexing || always) c.header("X-Robots-Tag", "noindex");
  });

  app.get("/health", async (c) => {
    await readCatalogOverview(db);
    return c.text("ok");
  });

  // Before the public API, so its public cache headers never reach an Admin answer.
  app.route("/api/admin", createAdminRoutes(db, admin, rateLimit));
  app.route("/api/suggestions", createSuggestionRoutes(db, rateLimit));
  app.route(
    "/api",
    createApiRoutes(db, registeredAdvisoryDraftReaders(), rateLimit, syncIntervalMinutes),
  );

  // Product, Vendor, Category, Advisory and threat profile pages read the database
  // for their <head>, so they share one per-IP limit like /api (ADR-0029).
  const limitPages = limitRequestsPerIp(db, rateLimit, "pages");
  for (const section of ["products", "vendors", "categories", "advisories", "threat-profiles"]) {
    app.use(`/${section}/*`, limitPages);
  }

  // For an uptime monitor: its alert is the Admin's (ADR-0055). Only Source IDs, never errors.
  app.get("/health/sync", limitPages, async (c) => {
    const health = await checkSyncHealth(db, syncIntervalMinutes);
    c.header("Cache-Control", "no-store");
    return c.json(health, health.healthy ? 200 : 503);
  });
  addSearchEngineRoutes(app, db, searchEngines, syncIntervalMinutes);
  serveWebsite(app, websiteDir, db, searchEngines);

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
