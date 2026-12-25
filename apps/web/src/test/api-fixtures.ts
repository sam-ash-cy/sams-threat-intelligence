import {
  type AdvisoryListItem,
  type AdvisoryPageResponse,
  advisoryListResponseSchema,
  advisoryPageResponseSchema,
  type BulletinSummary,
  bulletinListResponseSchema,
  type CategoryListResponse,
  type CategoryPageResponse,
  categoryListResponseSchema,
  categoryPageResponseSchema,
  fixFirstResponseSchema,
  SEVERITIES,
  type Severity,
  type SourceListResponse,
  sourceListResponseSchema,
  statsResponseSchema,
} from "@sti/core";

/**
 * API responses for website tests, typed by the contract and
 * encoded the way the server sends them, so dates go over the wire as strings.
 * All IDs, scores and dates are made-up examples.
 */

export function anAdvisorySummary(overrides: Partial<AdvisoryListItem> = {}): AdvisoryListItem {
  return {
    id: "CVE-2026-00001",
    title: "Memory corruption in the example component",
    severity: "critical",
    cvssScore: 9.8,
    cvssVersion: "3.1",
    publishedAt: new Date("2026-12-18T10:00:00Z"),
    exploitedAt: null,
    products: [{ slug: "php", name: "PHP", tier: "exact" }],
    bulletinCount: 0,
    fixStated: false,
    zeroDay: null,
    ...overrides,
  };
}

export const advisoryListWire = (items: AdvisoryListItem[], nextCursor: string | null = null) =>
  advisoryListResponseSchema.encode({
    items,
    total: items.length,
    bySeverity: Object.fromEntries(
      SEVERITIES.map((s) => [s, items.filter((i) => i.severity === s).length]),
    ) as Record<Severity, number>,
    nextCursor,
  });

/** A Fix this first list of one Exploited Advisory, and one possible Match. */
export const fixFirstWire = () =>
  fixFirstResponseSchema.encode({
    method: "fix-first-1",
    items: [
      {
        ...anAdvisorySummary({ id: "CVE-2026-00042", exploitedAt: new Date("2026-11-03") }),
        tier: 1,
        tierLabel: "Exploited",
        reasons: ["Exploited (KEV, 2026-11-03)", "EPSS 0.94 (2026-12-19)", "Critical 9.8"],
      },
    ],
    total: 1,
    tierCounts: [1, 0, 0, 0, 0],
    possible: [
      {
        ...anAdvisorySummary({ id: "CVE-2026-00043", severity: "low", cvssScore: 3.1 }),
        tier: 5,
        tierLabel: "Other",
        reasons: ["no EPSS score", "Low 3.1"],
      },
    ],
    possibleTotal: 1,
  });

export function aBulletin(overrides: Partial<BulletinSummary> = {}): BulletinSummary {
  return {
    title: "PHP 8.5.1 released",
    url: "https://www.php.net/releases/8_5_1.php",
    summary: "A bug-fix release.",
    publishedAt: new Date("2026-12-17T09:00:00Z"),
    product: { slug: "php", name: "PHP" },
    source: { id: "feed:www.php.net/feed.atom", name: "php.net", publisherKind: null },
    ...overrides,
  };
}

export const bulletinListWire = (items: BulletinSummary[]) =>
  bulletinListResponseSchema.encode({ items, total: items.length, nextCursor: null });

type CategoryListItem = CategoryListResponse["items"][number];

/** `GET /api/categories`; each Category is a top-level products Category unless given otherwise. */
export const categoriesWire = (
  items: (Pick<CategoryListItem, "slug" | "name" | "productCount"> & Partial<CategoryListItem>)[],
) =>
  categoryListResponseSchema.encode({
    items: items.map((c) => ({
      kind: "products",
      parents: [],
      icon: null,
      featured: false,
      section: false,
      totalProductCount: c.productCount,
      advisoryCount: null,
      linkCount: 0,
      feedItemCount: 0,
      description: null,
      ...c,
    })),
  });

/** `GET /api/categories/:slug`; a products Category with no text, links or children unless given. */
export const categoryWire = (
  category: Pick<CategoryPageResponse, "slug" | "name"> & Partial<CategoryPageResponse>,
) =>
  categoryPageResponseSchema.encode({
    kind: "products",
    description: null,
    icon: null,
    seoTitle: null,
    seoDescription: null,
    featured: false,
    parents: [],
    children: [],
    related: [],
    links: [],
    products: [],
    feeds: [],
    filterRule: null,
    advisoryCount: null,
    ...category,
  });

const nvdAttribution = {
  name: "NVD",
  homepage: "https://nvd.nist.gov/",
  termsUrl: "https://nvd.nist.gov/developers/terms-of-use",
  notice: "This product uses the NVD API but is not endorsed or certified by the NVD.",
  licence: null,
  licenceUrl: null,
};

const nvdTerms = {
  credit: "Vulnerability data from the National Vulnerability Database (NVD).",
  store: "full" as const,
  display: "full" as const,
  redistribute: "unknown" as const,
  commercial: "unknown" as const,
  reviewedAt: "2026-12-20",
  review: "needs-review" as const,
  caveats: "Commercial use is not confirmed.",
};

export function sourcesWire(
  items: Partial<SourceListResponse["items"][number]>[] = [{}],
  summary: Partial<Pick<SourceListResponse, "freshness" | "sourcesBehind" | "healthy">> = {},
) {
  return sourceListResponseSchema.encode({
    freshness: "current",
    sourcesBehind: 0,
    healthy: true,
    ...summary,
    items: items.map((s) => ({
      id: "nvd",
      route: "keyed" as const,
      reportsAdvisories: true,
      attribution: nvdAttribution,
      terms: nvdTerms,
      status: "working" as const,
      lastAttemptAt: new Date("2026-12-19T11:00:00Z"),
      lastSuccessAt: new Date("2026-12-19T11:00:00Z"),
      failingSince: null,
      lastError: null,
      syncIntervalMinutes: 60,
      behind: false,
      syncing: false,
      ...s,
    })),
  });
}

export function advisoryPageWire(overrides: Partial<AdvisoryPageResponse> = {}) {
  return advisoryPageResponseSchema.encode({
    id: "CVE-2026-00001",
    aliases: [
      { id: "CVE-2026-00001", kind: "CVE" },
      { id: "GHSA-2222-3333-4444", kind: "GHSA" },
    ],
    title: "Memory corruption in the example component",
    description: "A crafted request can corrupt memory.",
    severity: "critical",
    cvssScore: 9.8,
    cvssVersion: "3.1",
    publishedAt: new Date("2026-12-02T00:00:00Z"),
    modifiedAt: new Date("2026-12-10T00:00:00Z"),
    firstSeenAt: new Date("2026-12-02T06:00:00Z"),
    exploitedAt: new Date("2026-12-15T00:00:00Z"),
    epss: {
      cveId: "CVE-2026-00001",
      score: 0.0475,
      percentile: 0.9235,
      scoreDate: "2026-12-18",
      modelVersion: "v2026.06.15",
    },
    knownRansomwareUse: true,
    cvssVector: "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H",
    weaknesses: [
      {
        cweId: "CWE-787",
        name: "Out-of-bounds Write",
        sources: ["cve-list", "nvd"],
        fromCisaAdp: true,
        attackPatterns: [{ capecId: "CAPEC-100", name: "Overflow Buffers" }],
      },
    ],
    ssvc: {
      exploitation: "active",
      automatable: true,
      technicalImpact: "total",
      assessedAt: new Date("2026-12-03T00:00:00Z"),
    },
    hasExploitReference: false,
    zeroDay: null,
    scores: [{ sourceId: "nvd", version: "3.1", score: 9.8, vector: null, fromCveRecord: false }],
    affected: [
      {
        kind: "package",
        label: "package Packagist/php/php-src",
        sourceId: "osv",
        versions: {
          ranges: [{ type: "ECOSYSTEM", events: [{ introduced: "8.4.0" }, { fixed: "8.4.9" }] }],
        },
      },
    ],
    references: [
      { url: "https://example.com/advisory", type: "advisory" },
      { url: "https://example.com/fix", type: "patch" },
      { url: "javascript:alert(1)", type: "other" },
    ],
    remediations: [],
    products: [{ slug: "php", name: "PHP", tier: "exact", identifier: null }],
    sources: [
      {
        sourceId: "nvd",
        externalId: "CVE-2026-00001",
        recordUrl: "https://nvd.nist.gov/vuln/detail/CVE-2026-00001",
        fetchedAt: new Date("2026-12-10T00:00:00Z"),
        attribution: nvdAttribution,
      },
    ],
    ...overrides,
  });
}

const quiet = () => new Array<number>(12).fill(0);

/** Stat tile counts: 5 new Advisories this week against 2 the week before, the rest quiet. */
export const statsWire = () =>
  statsResponseSchema.encode({
    to: new Date("2026-12-19T12:00:00Z"),
    newAdvisories: [...quiet().slice(2), 2, 5],
    critical: [...quiet().slice(1), 1],
    exploited: quiet(),
    bulletins: [...quiet().slice(2), 3, 3],
  });
