import { type AdvisorySummary, SITE_NAME, slugSchema } from "@sti/core";
import {
  type Database,
  readAdvisoryList,
  readNewlyExploitedAdvisories,
  readProductHeadFacts,
  readVendorHeadFacts,
} from "@sti/db";
import { type Context, Hono } from "hono";
import { limitRequestsPerIp, type RateLimitSettings } from "../api/limit-requests-per-ip.ts";
import type { SearchEngineSettings } from "../seo/render-page-head.ts";
import { renderAtomFeed } from "./render-atom-feed.ts";

/** Entries per feed: about a month of a busy Product, and what readers keep. */
export const FEED_ENTRIES = 50;

const ATOM = "application/atom+xml; charset=utf-8";

/** `<slug>.atom`, the slug checked like every other slug. */
const slugOfFile = (file: string) => {
  const match = /^(.+)\.atom$/.exec(file);
  const slug = slugSchema.safeParse(match?.[1]);
  return slug.success ? slug.data : null;
};

/** A feed's path, for its page's `<link rel="alternate">` and "Feed" link. */
export const feedPaths = {
  exploited: "/feeds/exploited.atom",
  product: (slug: string) => `/feeds/products/${slug}.atom`,
  vendor: (slug: string) => `/feeds/vendors/${slug}.atom`,
};

/**
 * Atom feeds of the pages people follow, from the same queries as the pages:
 *
 *   GET /feeds/exploited.atom          newly known to be exploited, by the date KEV added them
 *   GET /feeds/products/<slug>.atom    a Product's latest Advisories
 *   GET /feeds/vendors/<slug>.atom     every Product of a Vendor's latest Advisories
 *
 * Public, so they share the per-IP limit of the pages (ADR-0029). A CDN may
 * keep them five minutes: data changes only at a Sync.
 */
export function createFeedRoutes(
  db: Database,
  rateLimit: RateLimitSettings,
  { siteUrl }: SearchEngineSettings,
) {
  const feeds = new Hono();
  feeds.use(limitRequestsPerIp(db, rateLimit, "pages"));

  const send = (
    c: Context,
    path: string,
    pagePath: string,
    title: string,
    advisories: readonly AdvisorySummary[],
    datedBy: "exploitedAt" | "publishedAt",
  ) =>
    c.body(
      renderAtomFeed({
        title: `${title} | ${SITE_NAME}`,
        selfUrl: `${siteUrl}${path}`,
        pageUrl: `${siteUrl}${pagePath}`,
        siteUrl,
        advisories,
        datedBy,
        now: new Date(),
      }),
      200,
      { "Content-Type": ATOM, "Cache-Control": "public, max-age=300" },
    );

  feeds.get("/exploited.atom", async (c) =>
    send(
      c,
      feedPaths.exploited,
      "/exploited",
      "Newly known to be exploited",
      await readNewlyExploitedAdvisories(db, FEED_ENTRIES),
      "exploitedAt",
    ),
  );

  feeds.get("/products/:file", async (c) => {
    const slug = slugOfFile(c.req.param("file"));
    const product = slug === null ? null : await readProductHeadFacts(db, slug);
    if (slug === null || product === null) return c.text("Not found", 404);
    const { items } = await readAdvisoryList(db, { product: [slug], limit: FEED_ENTRIES });
    return send(
      c,
      feedPaths.product(slug),
      `/products/${slug}`,
      `Advisories for ${product.name}`,
      items,
      "publishedAt",
    );
  });

  feeds.get("/vendors/:file", async (c) => {
    const slug = slugOfFile(c.req.param("file"));
    const vendor = slug === null ? null : await readVendorHeadFacts(db, slug);
    if (slug === null || vendor === null) return c.text("Not found", 404);
    const { items } = await readAdvisoryList(db, { vendor: [slug], limit: FEED_ENTRIES });
    return send(
      c,
      feedPaths.vendor(slug),
      `/vendors/${slug}`,
      `Advisories for ${vendor.name} products`,
      items,
      "publishedAt",
    );
  });

  return feeds;
}
