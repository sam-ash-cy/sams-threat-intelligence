import { stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { DEFAULT_SITE_NAME } from "@sti/core";
import type { Database } from "@sti/db";
import type { Hono } from "hono";
import { serveStatic } from "hono/serve-static";
import { requestLog } from "./logging/log-requests.ts";
import { readPageHead } from "./seo/read-page-head.ts";
import {
  escapeHtml,
  type PageHead,
  renderPageHead,
  type SearchEngineSettings,
  withPageHead,
} from "./seo/render-page-head.ts";
import type { SiteIdentityStore } from "./site/site-identity-store.ts";

/** Where `bun run web:build` writes the website (apps/web/dist). */
export const builtWebsiteDir = fileURLToPath(new URL("../../web/dist/", import.meta.url));

/** The Admin's or SITE_LOGO_PATH logo as the tab icon, in place of the built-in one. */
export function withSiteIcon(
  html: string,
  logoUrl: string | null,
  type: string | undefined,
): string {
  if (logoUrl === null || type === undefined) return html;
  const icon = `<link rel="icon" type="${escapeHtml(type)}" href="${escapeHtml(logoUrl)}" />`;
  return html.replace(/<link rel="icon"[^>]*>/, () => icon);
}

const isApiPath = (path: string) => path === "/api" || path.startsWith("/api/");

/**
 * Serves the built website: its files, then index.html for every
 * other page path, so the browser's router takes over. Hashed files under
 * /assets/ are cached for a year; index.html is always re-checked. `/api`
 * paths are never answered here. index.html goes out with the page's own
 * `<head>` from the database, so `/` and `/index.html` skip the
 * plain file.
 */
export function serveWebsite(
  app: Hono,
  dir: string,
  db: Database,
  searchEngines: SearchEngineSettings,
  site: SiteIdentityStore,
) {
  const plainFiles = serveStatic({
    root: dir,
    isDir: async (path) => (await stat(path).catch(() => null))?.isDirectory(),
    getContent: async (path) => {
      const file = Bun.file(path);
      return (await file.exists()) ? file : null;
    },
    onFound: (path, c) => {
      c.header(
        "Cache-Control",
        path.includes("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
      );
    },
  });
  // Browsers and crawlers that skip the <link rel="icon"> still ask for /favicon.ico.
  app.get("/favicon.ico", (c) => c.redirect("/favicon.svg", 301));
  app.use("*", (c, next) =>
    c.req.path === "/" || c.req.path === "/index.html" ? next() : plainFiles(c, next),
  );

  app.get("*", async (c, next) => {
    if (isApiPath(c.req.path) || c.req.path.startsWith("/assets/")) return next();
    const index = Bun.file(`${dir}/index.html`);
    if (!(await index.exists())) {
      return c.text("The website is not built yet: run `bun run web:build`.", 503);
    }
    // The page still loads when the database fails: then the default name, a generic noindex head.
    const shown = await site.current().catch((error: unknown) => {
      requestLog(c).error("Site name not read from the database, served the default", { error });
      return null;
    });
    const siteName = shown?.identity.name ?? DEFAULT_SITE_NAME;
    const facts: PageHead = await readPageHead(db, c.req.path).catch((error: unknown) => {
      requestLog(c).error("Page head not read from the database, served a generic one", { error });
      return {
        title: siteName,
        fullTitle: true,
        description: "",
        path: c.req.path,
        noindex: true,
      };
    });
    const head = renderPageHead(facts, searchEngines, siteName);
    c.header("Cache-Control", "no-cache");
    // The browser's router still shows its own "not found" page; crawlers see the 404.
    return c.html(
      withSiteIcon(
        withPageHead(await index.text(), head),
        shown?.identity.logoUrl ?? null,
        shown?.logo?.type,
      ),
      facts.notFound === true ? 404 : 200,
    );
  });
}
