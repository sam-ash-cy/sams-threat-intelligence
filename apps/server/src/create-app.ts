import type { Database } from "@sti/db";
import { readSourceHealth } from "@sti/db";
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { renderCatalogOverviewPage } from "./pages/catalog-overview-page.ts";
import { readCatalogOverview } from "./read-catalog-overview.ts";

/**
 * Builds the web app with all its routes. It takes the database as a parameter
 * and never opens one itself, so tests pass a throwaway test database.
 *
 *   GET /             catalog overview page (placeholder until apps/web exists)
 *   GET /api/catalog  the same data as JSON
 *   GET /api/sources  each Source's health and last Sync (ADR-0008)
 *   GET /health       "ok" when the server and database respond
 */
export function createApp(db: Database) {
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

  app.get("/api/sources", async (c) => c.json({ sources: await readSourceHealth(db) }));

  app.get("/", async (c) => c.html(renderCatalogOverviewPage(await readCatalogOverview(db))));

  // Never send stack traces or internals to the browser (ADR-0022).
  app.onError((error, c) => {
    console.error(error);
    return c.text("Internal server error", 500);
  });

  return app;
}
