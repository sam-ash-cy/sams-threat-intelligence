import { type Logger, silentLogger } from "@sti/core";
import type { Database } from "@sti/db";
import { registeredAdvisoryDraftReaders } from "@sti/sync";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { secureHeaders } from "hono/secure-headers";
import { type AdminSettings, createAdminRoutes } from "./admin/create-admin-routes.ts";
import { apiErrorResponse, InvalidRequestError } from "./api/api-error-response.ts";
import { createApiRoutes } from "./api/create-api-routes.ts";
import { createClientErrorRoutes } from "./api/create-client-error-routes.ts";
import { createSuggestionRoutes } from "./api/create-suggestion-routes.ts";
import { limitRequestsPerIp, type RateLimitSettings } from "./api/limit-requests-per-ip.ts";
import { checkSyncHealth } from "./check-sync-health.ts";
import { createFeedRoutes } from "./feeds/create-feed-routes.ts";
import { logRequests, requestLog } from "./logging/log-requests.ts";
import { addSearchEngineRoutes } from "./seo/add-search-engine-routes.ts";
import type { SearchEngineSettings } from "./seo/render-page-head.ts";
import { builtWebsiteDir, serveWebsite } from "./serve-website.ts";
import { createSiteRoutes, LOGO_CONTENT_SECURITY_POLICY } from "./site/create-site-routes.ts";
import { createSiteIdentityStore, type SiteIdentityFromEnv } from "./site/site-identity-store.ts";

/** The Admin pages and the Admin API, which Cloudflare Access also guards. */
const ADMIN_PATH = /^\/(api\/)?admin(\/|$)/;
/** The same paths in any letter case, as the browser's router would still match them. */
const ANY_CASE_ADMIN_PATH = /^\/(api\/)?admin(\/|$)/i;

/**
 * Builds the web app with all its routes. It takes the database as a parameter
 * and never opens one itself, so tests pass a throwaway test database.
 *
 *   /api/admin/...    the Admin login and Admin-only API, in admin/create-admin-routes.ts
 *   POST /api/suggestions  a Visitor's Suggestion, in api/create-suggestion-routes.ts
 *   POST /api/client-errors  an error from the website, logged
 *   GET /api/catalog  each Category with its Products, as JSON
 *   GET /api/...      the public read API, in api/create-api-routes.ts; its lists also answer a
 *                     POST with the query as a form body, for one too long for a URL
 *   GET /health       "ok" when the server and database respond
 *   GET /health/sync  503 when a Source other than a news feed has failed for a day, or the data is stale
 *   GET /feeds/...    Atom feeds of the Exploited list, a Product and a Vendor, in feeds/create-feed-routes.ts
 *   GET /robots.txt, /sitemap.xml, /sitemaps/...  for search engines
 *   GET anything else the built website, from `websiteDir`
 *
 * `adminDb` serves the Admin API: on Postgres `db` cancels a slow statement, and an
 * Admin's Catalog edit may have to wait longer than that for a rebuild to finish.
 * `rateLimit` caps /api requests per client IP; tests pass their own.
 * `syncIntervalMinutes` is the schedule's default, for /api/sources' freshness.
 * `admin` holds the Admin's password hash; with none, the Admin login refuses everyone.
 * `searchEngines` is the launch switch and public address; indexing is off by default.
 * `logger` gets one line per request and every server error; tests leave it silent.
 */
export function createApp(
  db: Database,
  {
    adminDb = db,
    websiteDir = builtWebsiteDir,
    rateLimit = { requestsPerMinute: 300 },
    syncIntervalMinutes = 60,
    admin = {},
    searchEngines = { siteUrl: "http://localhost:3000", indexing: false },
    logger = silentLogger,
    siteIdentity = {},
  }: {
    adminDb?: Database;
    websiteDir?: string;
    rateLimit?: RateLimitSettings;
    syncIntervalMinutes?: number;
    admin?: AdminSettings;
    searchEngines?: SearchEngineSettings;
    logger?: Logger;
    /** SITE_NAME and the SITE_LOGO_PATH file, which win over the Admin's settings. */
    siteIdentity?: SiteIdentityFromEnv;
  } = {},
) {
  const app = new Hono();
  const site = createSiteIdentityStore(db, siteIdentity);
  app.use(logRequests(logger.child({ component: "http" })));
  // Before secureHeaders, so this runs after it and replaces its policy for the logo alone.
  app.use("/api/site/logo", async (c, next) => {
    await next();
    if (c.res.ok) c.header("Content-Security-Policy", LOGO_CONTENT_SECURITY_POLICY);
  });

  // Strict security headers on every response. The website loads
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
      // Not `no-referrer`: under it browsers send `Origin: null` on same-origin
      // writes, which the Admin's Origin check must refuse. Other sites still get none.
      referrerPolicy: "same-origin",
      // The site uses none of these browser features, so no script may ask for them.
      permissionsPolicy: {
        accelerometer: [],
        browsingTopics: [],
        camera: [],
        displayCapture: [],
        geolocation: [],
        gyroscope: [],
        hid: [],
        magnetometer: [],
        microphone: [],
        payment: [],
        serial: [],
        usb: [],
      },
    }),
  );

  // Cloudflare Access guards /admin and /api/admin by the path as sent, but the
  // router decodes it, so `/api/%61dmin` would reach the Admin API past Access,
  // and the browser's router opens `/ADMIN` as the Admin page. An Admin path
  // must be spelled out as is, in lower case.
  app.use(async (c, next) => {
    if (ANY_CASE_ADMIN_PATH.test(c.req.path) && !ADMIN_PATH.test(new URL(c.req.url).pathname)) {
      return c.notFound();
    }
    await next();
  });

  // Gzip for lists, pages and scripts: the main script and the Product list are each about
  // 0.5 MB as plain text. Admin answers and pages stay plain, since they carry the CSRF token next to
  // what the Admin typed (the BREACH attack reads a secret from compressed sizes).
  const compressed = compress();
  app.use((c, next) => (ANY_CASE_ADMIN_PATH.test(c.req.path) ? next() : compressed(c, next)));

  // Before the launch nothing is indexed; the API and Admin pages never are.
  app.use(async (c, next) => {
    await next();
    const path = c.req.path;
    const always = path === "/api" || path.startsWith("/api/") || ADMIN_PATH.test(path);
    if (!searchEngines.indexing || always) c.header("X-Robots-Tag", "noindex");
  });

  app.get("/health", async (c) => {
    await db.execute(sql`select 1`);
    return c.text("ok");
  });

  // Before the public API, so its public cache headers never reach an Admin answer.
  app.route("/api/admin", createAdminRoutes(adminDb, admin, rateLimit, site));
  app.route("/api/site", createSiteRoutes(db, site, rateLimit));
  app.route("/api/suggestions", createSuggestionRoutes(db, rateLimit));
  app.route("/api/client-errors", createClientErrorRoutes(db, rateLimit));
  app.route(
    "/api",
    createApiRoutes(db, registeredAdvisoryDraftReaders(), rateLimit, syncIntervalMinutes),
  );

  // Product, Vendor, Category, Advisory and threat profile pages read the database
  // for their <head>, so they share one per-IP limit like /api.
  const limitPages = limitRequestsPerIp(db, rateLimit, "pages");
  for (const section of [
    "products",
    "vendors",
    "categories",
    "advisories",
    "threat-profiles",
    "ecosystems",
  ]) {
    app.use(`/${section}/*`, limitPages);
  }

  // For an uptime monitor: its alert is the Admin's. Only Source IDs, never errors.
  app.get("/health/sync", limitPages, async (c) => {
    const health = await checkSyncHealth(db, syncIntervalMinutes);
    if (!health.healthy) requestLog(c).warn("Sync health check failed", { health });
    c.header("Cache-Control", "no-store");
    return c.json(health, health.healthy ? 200 : 503);
  });
  app.route("/feeds", createFeedRoutes(db, rateLimit, searchEngines, site));
  addSearchEngineRoutes(app, db, searchEngines, syncIntervalMinutes);
  serveWebsite(app, websiteDir, db, searchEngines, site);

  const isApi = (path: string) => path === "/api" || path.startsWith("/api/");

  app.notFound((c) =>
    isApi(c.req.path) ? apiErrorResponse(c, 404, "not-found") : c.text("Not found", 404),
  );

  // Never send stack traces or internals to the browser.
  app.onError((error, c) => {
    if (error instanceof InvalidRequestError) {
      return apiErrorResponse(c, 400, "invalid-request", error.fields);
    }
    requestLog(c).error("Request failed", { method: c.req.method, path: c.req.path, error });
    return isApi(c.req.path)
      ? apiErrorResponse(c, 500, "internal-error")
      : c.text("Internal server error", 500);
  });

  return app;
}
