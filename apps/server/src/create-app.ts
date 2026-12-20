import type { Database } from "@sti/db";
import { registeredAdvisoryDraftReaders } from "@sti/sync";
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { apiErrorResponse, InvalidRequestError } from "./api/api-error-response.ts";
import { createApiRoutes } from "./api/create-api-routes.ts";
import type { RateLimitSettings } from "./api/limit-requests-per-ip.ts";
import { renderCatalogOverviewPage } from "./pages/catalog-overview-page.ts";
import { readCatalogOverview } from "./read-catalog-overview.ts";

/**
 * Builds the web app with all its routes. It takes the database as a parameter
 * and never opens one itself, so tests pass a throwaway test database.
 *
 *   GET /             catalog overview page (placeholder until apps/web exists)
 *   GET /api/catalog  the same data as JSON
 *   GET /api/...      the public read API (ADR-0029), in api/create-api-routes.ts
 *   GET /health       "ok" when the server and database respond
 *
 * `rateLimit` caps /api requests per client IP; tests pass their own.
 */
export function createApp(db: Database, rateLimit: RateLimitSettings = { requestsPerMinute: 300 }) {
  const app = new Hono();

  // Strict security headers on every response (ADR-0022). The placeholder page
  // uses one inline <style> and no scripts.
  app.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'none'"],
        styleSrc: ["'unsafe-inline'"],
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

  app.get("/api/catalog", async (c) => c.json({ categories: await readCatalogOverview(db) }));

  app.route("/api", createApiRoutes(db, registeredAdvisoryDraftReaders(), rateLimit));

  app.get("/", async (c) => c.html(renderCatalogOverviewPage(await readCatalogOverview(db))));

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
