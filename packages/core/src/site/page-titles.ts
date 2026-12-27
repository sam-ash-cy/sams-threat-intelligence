import type { ThreatProfileKind } from "../domain/threat-profile.ts";
import { DEFAULT_SITE_NAME } from "./site-identity.ts";

/**
 * Every page's title, shared by the server's `<head>` and the browser's
 * in-app navigation, so a page opened either way gets the same tab title.
 */

/** The fixed pages. A new one needs its description in the server's `read-page-head.ts` too. */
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

/** An unknown address, slug or ID. */
export const NOT_FOUND_TITLE = "Page not found";

/** `/products/:slug`, e.g. "nginx by F5". */
export const productPageTitle = (name: string, vendorName: string | null) =>
  vendorName === null ? name : `${name} by ${vendorName}`;

/** `/advisories/:id`: the ID, then the title when the Source gave one. */
export const advisoryPageTitle = (id: string, title: string) =>
  title === id ? id : `${id}: ${title}`;

/** A threat profile's kind on its own, where nothing around it says it is one. */
export const THREAT_PROFILE_KIND_NAMES: Record<ThreatProfileKind, string> = {
  actor: "Threat actor",
  malware: "Malware",
  tool: "Tool",
  campaign: "Campaign",
  technique: "ATT&CK technique",
};

/** `/threat-profiles/:sourceId/:externalId`, e.g. "APT28 (Threat actor)". */
export const threatProfilePageTitle = (name: string, kind: ThreatProfileKind) =>
  `${name} (${THREAT_PROFILE_KIND_NAMES[kind]})`;

/** `/ecosystems/:name`, e.g. "npm advisories". */
export const ecosystemPageTitle = (name: string) => `${name} advisories`;

/** The whole `<title>`: the page's own title, then the site name. */
export const fullPageTitle = (title: string, siteName: string = DEFAULT_SITE_NAME) =>
  `${title} | ${siteName}`;
