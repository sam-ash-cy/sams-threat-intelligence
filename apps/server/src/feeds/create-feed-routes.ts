import { type AdvisorySummary, osvEcosystemNameSchema, slugSchema } from "@sti/core";
import {
  type Database,
  hasEcosystemAdvisories,
  readAdvisoryList,
  readNewlyExploitedAdvisories,
  readProductHeadFacts,
  readVendorHeadFacts,
} from "@sti/db";
import { type Context, Hono } from "hono";
import { limitRequestsPerIp, type RateLimitSettings } from "../api/limit-requests-per-ip.ts";
import { shareRecentResults } from "../api/share-recent-results.ts";
import type { SearchEngineSettings } from "../seo/render-page-head.ts";
import type { SiteIdentityStore } from "../site/site-identity-store.ts";
import { renderAtomFeed } from "./render-atom-feed.ts";

/** Entries per feed: about a month of a busy Product, and what readers keep. */
export const FEED_ENTRIES = 50;

/**
 * Feed readers poll many feeds from a few shared IPs, so feeds count apart
 * from the pages, with this many times the pages' per-minute limit.
 */
const FEED_LIMIT_FACTOR = 5;
/** How long one rendered feed is reused: data changes only at a Sync. */
const FEED_REUSE_MS = 5 * 60_000;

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
  ecosystem: (name: string) => `/feeds/ecosystems/${encodeURIComponent(name)}.atom`,
};

/**
 * Atom feeds of the pages people follow, from the same queries as the pages:
 *
 *   GET /feeds/exploited.atom          newly known to be exploited, by the date KEV added them
 *   GET /feeds/products/<slug>.atom    a Product's latest Advisories
 *   GET /feeds/vendors/<slug>.atom     every Product of a Vendor's latest Advisories
 *   GET /feeds/ecosystems/<name>.atom  the latest Advisories naming a package of the ecosystem
 *
 * Public, so per-IP limited, in their own larger bucket. Each feed
 * is rendered at most once in five minutes, and a CDN may keep it as long.
 */
export function createFeedRoutes(
  db: Database,
  rateLimit: RateLimitSettings,
  { siteUrl }: SearchEngineSettings,
  site: SiteIdentityStore,
) {
  const feeds = new Hono();
  feeds.use(
    limitRequestsPerIp(
      db,
      { ...rateLimit, requestsPerMinute: rateLimit.requestsPerMinute * FEED_LIMIT_FACTOR },
      "feeds",
    ),
  );
  const reuse = shareRecentResults<string | null>(FEED_REUSE_MS, 1000);

  const render = async (
    path: string,
    pagePath: string,
    title: string,
    advisories: readonly AdvisorySummary[],
    datedBy: "exploitedAt" | "publishedAt",
  ) => {
    const siteName = (await site.current()).identity.name;
    return renderAtomFeed({
      title: `${title} | ${siteName}`,
      siteName,
      selfUrl: `${siteUrl}${path}`,
      pageUrl: `${siteUrl}${pagePath}`,
      siteUrl,
      advisories,
      datedBy,
      now: new Date(),
    });
  };

  /** The feed at `path`, rendered or reused; null is "no such feed". */
  const send = async (c: Context, path: string, compute: () => Promise<string | null>) => {
    const xml = await reuse(path, compute);
    if (xml === null) return c.text("Not found", 404);
    return c.body(xml, 200, { "Content-Type": ATOM, "Cache-Control": "public, max-age=300" });
  };

  feeds.get("/exploited.atom", (c) =>
    send(c, feedPaths.exploited, async () =>
      render(
        feedPaths.exploited,
        "/exploited",
        "Newly known to be exploited",
        await readNewlyExploitedAdvisories(db, FEED_ENTRIES),
        "exploitedAt",
      ),
    ),
  );

  feeds.get("/products/:file", (c) => {
    const slug = slugOfFile(c.req.param("file"));
    if (slug === null) return c.text("Not found", 404);
    return send(c, feedPaths.product(slug), async () => {
      const product = await readProductHeadFacts(db, slug);
      if (product === null) return null;
      const { items } = await readAdvisoryList(
        db,
        { product: [slug], limit: FEED_ENTRIES },
        { counted: false },
      );
      return render(
        feedPaths.product(slug),
        `/products/${slug}`,
        `Advisories for ${product.name}`,
        items,
        "publishedAt",
      );
    });
  });

  feeds.get("/vendors/:file", (c) => {
    const slug = slugOfFile(c.req.param("file"));
    if (slug === null) return c.text("Not found", 404);
    return send(c, feedPaths.vendor(slug), async () => {
      const vendor = await readVendorHeadFacts(db, slug);
      if (vendor === null) return null;
      const { items } = await readAdvisoryList(
        db,
        { vendor: [slug], limit: FEED_ENTRIES },
        { counted: false },
      );
      return render(
        feedPaths.vendor(slug),
        `/vendors/${slug}`,
        `Advisories for ${vendor.name} products`,
        items,
        "publishedAt",
      );
    });
  });

  feeds.get("/ecosystems/:file", (c) => {
    const name = osvEcosystemNameSchema.safeParse(/^(.+)\.atom$/.exec(c.req.param("file"))?.[1]);
    if (!name.success) return c.text("Not found", 404);
    const path = feedPaths.ecosystem(name.data);
    return send(c, path, async () => {
      if (!(await hasEcosystemAdvisories(db, name.data))) return null;
      const { items } = await readAdvisoryList(
        db,
        { ecosystem: name.data, limit: FEED_ENTRIES },
        { counted: false },
      );
      return render(
        path,
        `/ecosystems/${encodeURIComponent(name.data)}`,
        `Advisories for ${name.data} packages`,
        items,
        "publishedAt",
      );
    });
  });

  return feeds;
}
