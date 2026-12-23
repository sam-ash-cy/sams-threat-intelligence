import { SEVERITIES, type Severity, slugSchema, sourceIdSchema } from "@sti/core";
import { z } from "zod";

/**
 * The list filters, kept in the page URL so any view can be bookmarked or shared
 * (ADR-0016). A value that does not fit is dropped rather than failing the page.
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
  source: sourceIdSchema.optional().catch(undefined),
  q: z.string().trim().min(1).max(200).optional().catch(undefined),
  possible: z.boolean().optional().catch(undefined),
});
export type AdvisoryFilters = z.output<typeof advisoryFiltersSchema>;

export function selectedSeverities(filters: AdvisoryFilters): Severity[] {
  const parts = filters.severity?.split(",") ?? [];
  return SEVERITIES.filter((s) => parts.includes(s));
}

export const SEVERITY_LABELS: Record<Severity, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
  unscored: "Unscored",
};

/** Without the filter controls' choices; a search (`q`) and a picked Product stay. */
export function clearFilters(filters: AdvisoryFilters): AdvisoryFilters {
  return {
    ...filters,
    severity: undefined,
    exploited: undefined,
    published: undefined,
    category: undefined,
    source: undefined,
    possible: undefined,
  };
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
  if (filters.published) add("published", `Published: last ${filters.published}`);
  if (filters.category) {
    add("category", `Category: ${nameOf.category(filters.category) ?? filters.category}`);
  }
  if (filters.source) add("source", `Source: ${nameOf.source(filters.source) ?? filters.source}`);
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
    const days = PUBLISHED_WINDOWS[filters.published];
    // Rounded down to the hour, so re-renders keep the same query (and cache key)
    // and a list grown with "Show more" is not reset.
    // shortcut: the key still changes once an hour, resetting a long-open list; keep the
    // window's start in the URL if that bites.
    const hour = 3_600_000;
    const from = Math.floor(now / hour) * hour - days * 24 * hour;
    params.set("publishedFrom", new Date(from).toISOString());
  }
  if (filters.category) params.set("category", filters.category);
  const productList = filters.product ? [filters.product] : products;
  if (productList.length > 0) params.set("product", productList.join(","));
  if (!filters.product && vendors.length > 0) params.set("vendor", vendors.join(","));
  if (filters.source) params.set("source", filters.source);
  if (filters.q) params.set("q", filters.q);
  if (filters.possible) params.set("possible", "true");
  return params;
}
