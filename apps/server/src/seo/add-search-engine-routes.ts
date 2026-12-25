import { countSitemapPages, type Database, readSitemapUrls, SITEMAP_KINDS } from "@sti/db";
import type { Hono } from "hono";
import { z } from "zod";
import { shareRecentResults } from "../api/share-recent-results.ts";
import { escapeHtml, type SearchEngineSettings } from "./render-page-head.ts";

/** The fixed pages worth indexing; search and Following are `noindex`. */
const FIXED_PAGES = [
  "/",
  "/products",
  "/vendors",
  "/news",
  "/exploited",
  "/this-week",
  "/fix-first",
  "/categories",
  "/threat-profiles",
  "/ecosystems",
  "/status",
  "/about",
  "/privacy",
  "/terms",
];

const URL_PATH = {
  products: "/products/",
  vendors: "/vendors/",
  categories: "/categories/",
  advisories: "/advisories/",
  "threat-profiles": "/threat-profiles/",
} as const;

const sitemapFileSchema = z
  .string()
  .regex(/^(pages|products|vendors|categories|advisories|threat-profiles)-([1-9][0-9]{0,5})\.xml$/);

const XML = "application/xml; charset=utf-8";

/**
 * /robots.txt, the /sitemap.xml index and its /sitemaps/<kind>-<page>.xml
 * pages, built from our database. Before the launch robots.txt
 * disallows everything.
 */
export function addSearchEngineRoutes(
  app: Hono,
  db: Database,
  settings: SearchEngineSettings,
  syncIntervalMinutes: number,
) {
  // shortcut: kept for one Sync interval rather than cleared when a Sync ends; hook the runner's end if stale sitemaps matter.
  const ttlMs = Math.max(syncIntervalMinutes, 5) * 60_000;
  const share = shareRecentResults<string>(ttlMs, 1_000);
  const shareCounts = shareRecentResults<Awaited<ReturnType<typeof countSitemapPages>>>(ttlMs, 1);
  const pageCounts = () => shareCounts("counts", () => countSitemapPages(db));
  const url = (path: string) => escapeHtml(`${settings.siteUrl}${path}`);
  const cacheHeaders = { "Content-Type": XML, "Cache-Control": "public, max-age=3600" };

  app.get("/robots.txt", (c) =>
    c.text(
      settings.indexing
        ? `User-agent: *\nDisallow: /api/\n\nSitemap: ${settings.siteUrl}/sitemap.xml\n`
        : "User-agent: *\nDisallow: /\n",
    ),
  );

  app.get("/sitemap.xml", async (c) => {
    const xml = await share("index", async () => {
      const pages = await pageCounts();
      const files = [
        "pages-1.xml",
        ...SITEMAP_KINDS.flatMap((kind) =>
          Array.from({ length: pages[kind] }, (_, i) => `${kind}-${i + 1}.xml`),
        ),
      ];
      return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${files.map((f) => `  <sitemap><loc>${url(`/sitemaps/${f}`)}</loc></sitemap>`).join("\n")}
</sitemapindex>
`;
    });
    return c.body(xml, 200, cacheHeaders);
  });

  app.get("/sitemaps/:file", async (c) => {
    const file = sitemapFileSchema.safeParse(c.req.param("file"));
    if (!file.success) return c.notFound();
    const [, kind, page] = /^([a-z-]+)-([0-9]+)\.xml$/.exec(file.data) ?? [];
    const number = Number(page);
    // Only pages the index lists, so made-up page numbers never reach the database.
    const last = kind === "pages" ? 1 : (await pageCounts())[kind as keyof typeof URL_PATH];
    if (number > last) return c.notFound();
    const xml = await share(file.data, async () => {
      const entries =
        kind === "pages"
          ? FIXED_PAGES.map((path) => `  <url><loc>${url(path)}</loc></url>`)
          : await readKindPage(kind as keyof typeof URL_PATH, number);
      return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join("\n")}
</urlset>
`;
    });
    return c.body(xml, 200, cacheHeaders);
  });

  async function readKindPage(kind: keyof typeof URL_PATH, page: number) {
    const rows = await readSitemapUrls(db, kind, page);
    return rows.map((row) => {
      // A threat profile's key is `sourceId/externalId`: encode each part.
      const key =
        kind === "threat-profiles"
          ? row.key.split("/").map(encodeURIComponent).join("/")
          : encodeURIComponent(row.key);
      const lastmod =
        row.updatedAt === null ? "" : `<lastmod>${row.updatedAt.toISOString()}</lastmod>`;
      return `  <url><loc>${url(`${URL_PATH[kind]}${key}`)}</loc>${lastmod}</url>`;
    });
  }
}
