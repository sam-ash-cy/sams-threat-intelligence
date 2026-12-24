/**
 * The site's name and the titles of its fixed pages, shared by the server's
 * `<head>` (ADR-0050) and the browser's in-app navigation, so a page opened
 * either way gets the same tab title (ADR-0068).
 */
export const SITE_NAME = "Threat Intel";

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
} as const;

/** The Admin area's pages (ADR-0051); never indexed, whatever the path (ADR-0050). */
export const ADMIN_PAGE_TITLES = {
  "/admin": "Admin: needs attention",
  "/admin/review": "Admin: review",
  "/admin/sources": "Admin: data sources",
  "/admin/catalog": "Admin: catalog",
  "/admin/labels": "Admin: labels and relations",
  "/admin/audit": "Admin: audit log",
} as const;
export type AdminPagePath = keyof typeof ADMIN_PAGE_TITLES;

/** `/ecosystems/:name`, e.g. "npm advisories". */
export const ecosystemPageTitle = (name: string) => `${name} advisories`;

/** The whole `<title>`: the page's own title, then the site name. */
export const fullPageTitle = (title: string) => `${title} | ${SITE_NAME}`;
