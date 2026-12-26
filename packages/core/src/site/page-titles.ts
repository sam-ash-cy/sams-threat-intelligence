import { DEFAULT_SITE_NAME } from "./site-identity.ts";

/**
 * The titles of the site's fixed pages, shared by the server's
 * `<head>` and the browser's in-app navigation, so a page opened
 * either way gets the same tab title.
 */

export const FIXED_PAGE_TITLES = {
  "/": "Latest security advisories",
  "/products": "Products",
  "/vendors": "Vendors",
  "/news": "News",
  "/exploited": "Known exploited advisories",
  "/this-week": "This week",
  "/fix-first": "Fix this first",
  "/categories": "Categories",
  "/about": "About",
  "/search": "Search",
  "/threat-profiles": "Threat profiles",
  "/following": "Following",
  "/suggest": "Suggest a product",
  "/admin": "Admin",
  "/ecosystems": "Package ecosystems",
  "/status": "Data sources and status",
  "/privacy": "Privacy notice",
  "/terms": "Terms of use",
} as const;

/** The Admin area's pages; never indexed, whatever the path. */
export const ADMIN_PAGE_TITLES = {
  "/admin": "Admin: needs attention",
  "/admin/suggestions": "Admin: suggestions",
  "/admin/catalog": "Admin: catalogue",
  "/admin/matches": "Admin: possible matches",
  "/admin/conflicts": "Admin: merge conflicts",
  "/admin/labels": "Admin: zero-day labels",
  "/admin/threats": "Admin: threat relations",
  "/admin/sources": "Admin: data sources",
  "/admin/audit": "Admin: audit log",
  "/admin/sign-ins": "Admin: sign-in log",
  "/admin/settings": "Admin: site name and logo",
} as const;
export type AdminPagePath = keyof typeof ADMIN_PAGE_TITLES;

/** `/ecosystems/:name`, e.g. "npm advisories". */
export const ecosystemPageTitle = (name: string) => `${name} advisories`;

/** The whole `<title>`: the page's own title, then the site name. */
export const fullPageTitle = (title: string, siteName: string = DEFAULT_SITE_NAME) =>
  `${title} | ${siteName}`;
