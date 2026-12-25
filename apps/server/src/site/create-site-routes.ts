import { siteIdentitySchema } from "@sti/core";
import type { Database } from "@sti/db";
import { Hono } from "hono";
import { apiErrorResponse } from "../api/api-error-response.ts";
import { limitRequestsPerIp, type RateLimitSettings } from "../api/limit-requests-per-ip.ts";
import type { SiteIdentityStore } from "./site-identity-store.ts";

/**
 * The site's name and logo, for every page:
 *
 *   GET /api/site          { name, logoUrl }, never served from cache unchecked
 *   GET /api/site/logo?v=  the logo file; cached for good when `v` is the current version
 */
/** The logo's own policy: an SVG opened on its own runs nothing and loads nothing. */
export const LOGO_CONTENT_SECURITY_POLICY =
  "default-src 'none'; style-src 'unsafe-inline'; sandbox; frame-ancestors 'none'";

export function createSiteRoutes(
  db: Database,
  store: SiteIdentityStore,
  rateLimit: RateLimitSettings,
) {
  const site = new Hono();
  site.use(limitRequestsPerIp(db, rateLimit));
  site.get("/", async (c) => {
    // Asked again each time, so an Admin change shows on the next read, not a minute later.
    c.header("Cache-Control", "no-cache");
    return c.json(siteIdentitySchema.encode((await store.current()).identity));
  });
  site.get("/logo", async (c) => {
    const { logo, logoVersion } = await store.current();
    if (logo === null) return apiErrorResponse(c, 404, "not-found");
    c.header("Content-Type", logo.type);
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Content-Disposition", "inline");
    c.header(
      "Cache-Control",
      c.req.query("v") === logoVersion ? "public, max-age=31536000, immutable" : "no-cache",
    );
    return c.body(new Uint8Array(logo.bytes));
  });
  return site;
}
