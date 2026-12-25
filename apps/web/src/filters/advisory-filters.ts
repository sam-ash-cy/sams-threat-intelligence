import {
  ADVISORY_SORTS,
  MAX_SOURCES_PER_FILTER,
  SEVERITIES,
  type Severity,
  slugSchema,
  sourceIdSchema,
} from "@sti/core";
import { z } from "zod";

/**
 * The list filters, kept in the page URL so any view can be bookmarked or shared.
 * A value that does not fit is dropped rather than failing the page.
 */
export const PUBLISHED_WINDOWS = { "24h": 1, "7d": 7, "30d": 30, "90d": 90 } as const;
export type PublishedWindow = keyof typeof PUBLISHED_WINDOWS;

export const advisoryFiltersSchema = z.object({
  /** Comma list, e.g. `critical,high`, as in the API. */
  severity: z
    .string()
    .regex(/^[a-z,]+$/)
    .optional()
    .catch(undefined),
  exploited: z.boolean().optional().catch(undefined),
  // shortcut: fixed windows only, no custom date range; add from/to fields when Visitors ask.
  published: z
    .enum(Object.keys(PUBLISHED_WINDOWS) as [PublishedWindow, ...PublishedWindow[]])
    .optional()
    .catch(undefined),
  category: slugSchema.optional().catch(undefined),
  product: slugSchema.optional().catch(undefined),
  /** Comma list of Source IDs, at most MAX_SOURCES_PER_FILTER. */
  source: z
    .string()
    .refine((text) => {
      const ids = text.split(",");
      return (
        ids.length <= MAX_SOURCES_PER_FILTER &&
        ids.every((id) => sourceIdSchema.safeParse(id).success)
      );
    })
    .optional()
    .catch(undefined),
  q: z.string().trim().min(1).max(200).optional().catch(undefined),
  possible: z.boolean().optional().catch(undefined),
  /** Added to CISA KEV in this window: the Exploited page and the home sentence. */
  added: z
    .enum(Object.keys(PUBLISHED_WINDOWS) as [PublishedWindow, ...PublishedWindow[]])
    .optional()
    .catch(undefined),
  /** Left out: newest published first. */
  sort: z.enum(ADVISORY_SORTS).optional().catch(undefined),
});
export type AdvisoryFilters = z.output<typeof advisoryFiltersSchema>;

export function selectedSeverities(filters: AdvisoryFilters): Severity[] {
  const parts = filters.severity?.split(",") ?? [];
  return SEVERITIES.filter((s) => parts.includes(s));
}

export const selectedSources = (filters: AdvisoryFilters): string[] =>
  filters.source?.split(",") ?? [];

/** The comma list with `item` added or taken out; undefined when nothing is left. */
export function toggleInList(list: readonly string[], item: string): string | undefined {
  const next = list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
  return next.length > 0 ? next.join(",") : undefined;
}

export const SEVERITY_LABELS: Record<Severity, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
  unscored: "Unscored",
};

/**
 * Every filter, picked Product and sort off; only a search (`q`) stays, as it has its own Clear.
 * On a ranked (Fix this first) list only its own filters go: the rest belong to the hidden Advisories tab.
 */
export function clearFilters(filters: AdvisoryFilters, ranked = false): AdvisoryFilters {
  if (!ranked) return { q: filters.q };
  const kept = { ...filters };
  for (const key of FIX_FIRST_FILTER_KEYS) delete kept[key];
  return kept;
}

/** The sort's words, beside the result count. */
export const SORT_LABELS = {
  published: "Newest published first",
  exploited: "Newest added to CISA KEV first",
  score: "Highest score first",
} as const;

/** "Last 7 days" for a window key. */
export const windowLabel = (window: PublishedWindow) =>
  window === "24h" ? "last 24 hours" : `last ${PUBLISHED_WINDOWS[window]} days`;

const DAY = 86_400_000;
const HOUR = 3_600_000;

/**
 * The start of a published window, rounded down to the hour, so re-renders
 * keep the same query (and cache key) and a list grown with "Show more" is
 * not reset. Bulletin lists use it too.
 */
// shortcut: the key still changes once an hour, resetting a long-open list; keep the
// window's start in the URL if that bites.
export function publishedSince(window: PublishedWindow, now = Date.now()): Date {
  return new Date(Math.floor(now / HOUR) * HOUR - PUBLISHED_WINDOWS[window] * DAY);
}

/**
 * The first UTC day of a KEV window: KEV dates are whole days, so "last 7
 * days" is today and the 6 before, the days the home sentence counts.
 */
export function addedSince(window: PublishedWindow, now = Date.now()): Date {
  const days = PUBLISHED_WINDOWS[window];
  return new Date(Math.floor(now / DAY) * DAY - (days - 1) * DAY);
}

/** One entry per filter that is on, with the filters left once it is removed. */
export function describeActiveFilters(
  filters: AdvisoryFilters,
  nameOf: {
    category: (slug: string) => string | undefined;
    source: (id: string) => string | undefined;
  },
): { key: keyof AdvisoryFilters; label: string; without: AdvisoryFilters }[] {
  const severities = selectedSeverities(filters);
  const active: ReturnType<typeof describeActiveFilters> = severities.map((severity) => ({
    key: "severity",
    label: `Severity: ${SEVERITY_LABELS[severity]}`,
    without: {
      ...filters,
      severity: severities.filter((s) => s !== severity).join(",") || undefined,
    },
  }));
  const add = (key: keyof AdvisoryFilters, label: string) =>
    active.push({ key, label, without: { ...filters, [key]: undefined } });
  if (filters.exploited) add("exploited", "Exploited only");
  if (filters.published) add("published", `Published: ${windowLabel(filters.published)}`);
  if (filters.added) add("added", `Added to CISA KEV: ${windowLabel(filters.added)}`);
  if (filters.category) {
    add("category", `Category: ${nameOf.category(filters.category) ?? filters.category}`);
  }
  const sources = selectedSources(filters);
  for (const id of sources) {
    active.push({
      key: "source",
      label: `Source: ${nameOf.source(id) ?? id}`,
      without: { ...filters, source: toggleInList(sources, id) },
    });
  }
  if (filters.possible) add("possible", "Possible matches included");
  return active;
}

/**
 * The `/api/advisories` query for these filters. `products` and `vendors` (a
 * Visitor's Follows, or the page's own Product or Vendor) narrow the list
 * further; an Advisory of either counts. A Product picked in the filters wins.
 */
export function advisoryListParams(
  filters: AdvisoryFilters,
  {
    products = [],
    vendors = [],
    now = Date.now(),
  }: { products?: readonly string[]; vendors?: readonly string[]; now?: number } = {},
): URLSearchParams {
  const params = new URLSearchParams();
  const severities = selectedSeverities(filters);
  if (severities.length > 0) params.set("severity", severities.join(","));
  if (filters.exploited) params.set("exploited", "true");
  if (filters.published) {
    params.set("publishedFrom", publishedSince(filters.published, now).toISOString());
  }
  if (filters.added) params.set("exploitedFrom", addedSince(filters.added, now).toISOString());
  if (filters.sort) params.set("sort", filters.sort);
  if (filters.category) params.set("category", filters.category);
  const productList = filters.product ? [filters.product] : products;
  if (productList.length > 0) params.set("product", productList.join(","));
  if (!filters.product && vendors.length > 0) params.set("vendor", vendors.join(","));
  if (filters.source) params.set("source", filters.source);
  if (filters.q) params.set("q", filters.q);
  if (filters.possible) params.set("possible", "true");
  return params;
}

/** The filters a Fix this first list takes. */
export const FIX_FIRST_FILTER_KEYS = ["severity", "exploited", "published"] as const;

/**
 * The `/api/fix-first` query: the list's `scope` (Product, Vendor, Category,
 * Follows or the whole Catalog) narrowed by severity, exploited and published.
 * The API takes no other filter, so the rest are left out.
 */
export function fixFirstParams(
  scope: URLSearchParams,
  filters: AdvisoryFilters,
  now = Date.now(),
): URLSearchParams {
  const params = new URLSearchParams(scope);
  const severities = selectedSeverities(filters);
  if (severities.length > 0) params.set("severity", severities.join(","));
  if (filters.exploited) params.set("exploited", "true");
  if (filters.published) {
    params.set("publishedFrom", publishedSince(filters.published, now).toISOString());
  }
  return params;
}
