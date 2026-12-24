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
  "/categories": "Categories",
  "/about": "About",
  "/search": "Search",
  "/threat-profiles": "Threat profiles",
  "/following": "Following",
  "/suggest": "Suggest a product",
  "/admin": "Admin",
} as const;

/** The whole `<title>`: the page's own title, then the site name. */
export const fullPageTitle = (title: string) => `${title} | ${SITE_NAME}`;
