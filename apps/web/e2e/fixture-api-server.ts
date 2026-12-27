import {
  productFixesResponseSchema,
  productListResponseSchema,
  productPageResponseSchema,
  searchResponseSchema,
  vendorListResponseSchema,
  vendorPageResponseSchema,
} from "@sti/core";
import {
  aBulletin,
  advisoryListWire,
  advisoryPageWire,
  anAdvisorySummary,
  bulletinListWire,
  categoriesWire,
  fixFirstWire,
  sourcesWire,
  statsWire,
} from "../src/test/api-fixtures.ts";
import { answerAdmin } from "./fixture-admin-api.ts";

/**
 * A fake `/api` for the end-to-end tests and screenshots: the made-up records of
 * `src/test/api-fixtures.ts`, so the browser never needs a database or the network.
 * Vite's dev server sends `/api` here (`API_ORIGIN` in vite.config.ts).
 */

const NO_SEVERITIES = { critical: 0, high: 0, medium: 0, low: 0, unscored: 0 };
const day = (n: number) => new Date(Date.UTC(2026, 11, 20 - n, 9));
const advisories = [
  anAdvisorySummary({ exploitedAt: day(1) }),
  anAdvisorySummary({
    id: "CVE-2026-00002",
    title: "Authentication bypass in the admin login of WordPress",
    severity: "high",
    cvssScore: 8.1,
    publishedAt: day(1),
    products: [{ slug: "wordpress", name: "WordPress", tier: "exact" }],
  }),
  anAdvisorySummary({
    id: "GHSA-2222-3333-4444",
    title: "Cross-site scripting in Laravel validation messages",
    severity: "medium",
    cvssScore: 5.4,
    publishedAt: day(2),
    products: [{ slug: "laravel", name: "Laravel", tier: "exact" }],
  }),
  anAdvisorySummary({
    id: "CVE-2026-00004",
    title: "Remote code execution in Drupal core form API",
    severity: "critical",
    cvssScore: 9.1,
    publishedAt: day(3),
    exploitedAt: day(2),
    products: [{ slug: "drupal", name: "Drupal", tier: "name" }],
  }),
  anAdvisorySummary({
    id: "CVE-2026-00005",
    title: "Denial of service in PHP's multipart parser",
    severity: "low",
    cvssScore: 3.7,
    publishedAt: day(4),
  }),
];
const products = [
  { slug: "drupal", name: "Drupal" },
  { slug: "elementor", name: "Elementor" },
  { slug: "laravel", name: "Laravel" },
  { slug: "php", name: "PHP" },
  { slug: "wordpress", name: "WordPress" },
];
const vendors = [
  { slug: "drupal", name: "Drupal", productSlugs: ["drupal"] },
  { slug: "laravel", name: "Laravel", productSlugs: ["laravel"] },
  { slug: "php-group", name: "The PHP Group", productSlugs: ["php"] },
  { slug: "wordpress", name: "WordPress Foundation", productSlugs: ["elementor", "wordpress"] },
];
const bulletins = [
  aBulletin(),
  aBulletin({
    // Long enough to be cut short at 375 px: its link's note must not widen the page.
    title:
      "WordPress 6.9.1 security release, fixing three cross-site scripting flaws in the block editor",
    url: "https://wordpress.org/news/6-9-1/",
    publishedAt: day(1),
    product: { slug: "wordpress", name: "WordPress" },
    source: { id: "feed:wordpress.org", name: "wordpress.org", publisherKind: "vendor" },
  }),
];

function productPage(slug: string) {
  const product = products.find((p) => p.slug === slug);
  if (product === undefined) return undefined;
  const vendor = vendors.find((v) => v.productSlugs.includes(slug));
  return productPageResponseSchema.encode({
    ...product,
    vendor: vendor === undefined ? null : { slug: vendor.slug, name: vendor.name },
    description: `${product.name}, as listed in the made-up test catalog.`,
    website: "https://example.com",
    categories: [{ slug: "languages", name: "Languages" }],
    identifiers: [{ kind: "cpe", label: `cpe:2.3:a:example:${slug}` }],
    feeds: [],
    lifecycle: [],
    releases: [],
    lifecycleSource: null,
    stats: {
      advisories: 2,
      exploited: 1,
      bySeverity: { critical: 1, high: 1, medium: 0, low: 0, unscored: 0 },
      byYear: [{ year: 2026, advisories: 2, exploited: 1 }],
    },
    coverage: [],
  });
}

function vendorPage(slug: string) {
  const vendor = vendors.find((v) => v.slug === slug);
  if (vendor === undefined) return undefined;
  return vendorPageResponseSchema.encode({
    slug,
    name: vendor.name,
    description: null,
    website: "https://example.com",
    securityUrl: null,
    products: products.filter((p) => vendor.productSlugs.includes(p.slug)),
    coverage: { uncoveredProducts: [], sources: [] },
  });
}

function search(q: string) {
  const words = q.toLowerCase();
  const id = advisories.find((a) => a.id.toLowerCase() === words);
  const found = {
    advisories: advisories
      .filter((a) => `${a.id} ${a.title}`.toLowerCase().includes(words))
      .map(({ id, title, severity }) => ({ id, title, severity })),
    products: products.filter((p) => p.name.toLowerCase().includes(words)),
    vendors: vendors
      .filter((v) => v.name.toLowerCase().includes(words))
      .map(({ slug, name }) => ({ slug, name })),
  };
  return searchResponseSchema.encode({
    idMatch: id === undefined ? null : { kind: "advisory", id: id.id },
    filter: null,
    ...found,
    categories: [],
    bulletins: [],
    threatProfiles: [],
    counts: {
      advisories: found.advisories.length,
      products: found.products.length,
      vendors: found.vendors.length,
      categories: 0,
      bulletins: 0,
      threatProfiles: 0,
    },
  });
}

// More Sources than a filter group shows at first, so the e2e checks see a long group.
const sources = sourcesWire([
  {},
  ...Array.from({ length: 19 }, (_, i) => ({
    id: `feed-${i + 1}`,
    attribution: {
      name: `Feed ${i + 1}`,
      homepage: `https://feed-${i + 1}.example/`,
      termsUrl: `https://feed-${i + 1}.example/terms`,
      notice: null,
      licence: null,
      licenceUrl: null,
    },
  })),
]);

function answer(url: URL): unknown {
  const path = url.pathname;
  const q = url.searchParams;
  if (path === "/api/stats") return statsWire();
  if (path === "/api/sources") return sources;
  if (path === "/api/ecosystems") {
    return {
      items: [
        {
          name: "npm",
          advisoryCount: 2,
          exploitedCount: 1,
          packageCount: 2,
          newestAt: "2026-04-01T00:00:00.000Z",
          bySeverity: { ...NO_SEVERITIES, critical: 1, high: 1 },
        },
        {
          name: "PyPI",
          advisoryCount: 1,
          exploitedCount: 0,
          packageCount: 1,
          newestAt: "2026-03-01T00:00:00.000Z",
          bySeverity: { ...NO_SEVERITIES, medium: 1 },
        },
      ],
    };
  }
  if (path === "/api/ecosystems/PyPI/packages") {
    const bySeverity = { ...NO_SEVERITIES, medium: 1 };
    return { items: [{ name: "django", advisoryCount: 1, bySeverity, newestAt: null }], total: 1 };
  }
  if (path === "/api/ecosystems/npm/packages") {
    return {
      items: [
        {
          name: "lodash",
          advisoryCount: 1,
          bySeverity: { ...NO_SEVERITIES, critical: 1 },
          newestAt: "2026-04-01T00:00:00.000Z",
        },
        {
          name: "@scope/left-pad",
          advisoryCount: 1,
          bySeverity: { ...NO_SEVERITIES, high: 1 },
          newestAt: "2026-02-01T00:00:00.000Z",
        },
      ],
      total: 2,
    };
  }
  if (path === "/api/fix-first") {
    const wire = fixFirstWire();
    const severities = q.get("severity")?.split(",");
    if (!severities) return wire;
    const items = wire.items.filter((i) => severities.includes(i.severity));
    const possible = wire.possible.filter((i) => severities.includes(i.severity));
    return {
      ...wire,
      items,
      total: items.length,
      tierCounts: [items.length, 0, 0, 0, 0],
      possible,
      possibleTotal: possible.length,
    };
  }
  if (path === "/api/categories") {
    return categoriesWire([
      { slug: "languages", name: "Languages", productCount: 1, featured: true },
      { slug: "cms", name: "CMS and web apps", productCount: 3, featured: true },
    ]);
  }
  if (path === "/api/bulletins/publishers") return { items: ["vendor"] };
  if (path === "/api/bulletins") return bulletinListWire(q.has("breaking") ? [] : bulletins);
  if (path === "/api/advisories") {
    let items = advisories;
    if (q.get("exploited") === "true") items = items.filter((a) => a.exploitedAt !== null);
    if (q.get("ecosystem") === "PyPI") items = items.slice(0, 1);
    const product = q.get("product");
    if (product) items = items.filter((a) => a.products.some((p) => p.slug === product));
    return advisoryListWire(items);
  }
  if (path === "/api/search") return search(q.get("q") ?? "");
  if (path === "/api/products") {
    const slugs = q.get("slug")?.split(",");
    const withVendor = products.map((p) => ({
      ...p,
      vendor: vendors.find((v) => v.productSlugs.includes(p.slug))?.name ?? null,
      category: null,
      advisories: countsOf(p.slug),
    }));
    return productListResponseSchema.encode({
      items: slugs === undefined ? withVendor : withVendor.filter((p) => slugs.includes(p.slug)),
      ...(slugs === undefined && { vendorCount: vendors.length }),
    });
  }
  if (path === "/api/vendors") {
    const slugs = q.get("slug")?.split(",");
    return vendorListResponseSchema.encode({
      items: (slugs === undefined ? vendors : vendors.filter((v) => slugs.includes(v.slug))).map(
        (v) => ({ ...v, advisories: { bySeverity: NO_SEVERITIES, exploited: 0 } }),
      ),
      ...(slugs === undefined && { productCount: products.length }),
    });
  }
  const [, , section, key, sub] = path.split("/");
  if (section === "advisories" && key !== undefined) {
    const summary = advisories.find((a) => a.id === decodeURIComponent(key));
    return summary && advisoryPageWire({ id: summary.id, title: summary.title });
  }
  if (section === "products" && key !== undefined && sub === "fixes") {
    return productFixesResponseSchema.encode({ items: [], total: 0, nextCursor: null });
  }
  if (section === "products" && key !== undefined) return productPage(key);
  if (section === "vendors" && key !== undefined) return vendorPage(key);
  return undefined;
}

/** A Product's fixture Advisories, counted the way the API counts them. */
function countsOf(slug: string) {
  const mine = advisories.filter((a) => a.products.some((p) => p.slug === slug));
  const bySeverity = { ...NO_SEVERITIES };
  for (const a of mine) bySeverity[a.severity ?? "unscored"]++;
  return { bySeverity, exploited: mine.filter((a) => a.exploitedAt !== null).length };
}

const port = Number(process.env["E2E_API_PORT"] ?? 3999);
Bun.serve({
  port,
  hostname: "127.0.0.1",
  async fetch(request) {
    const admin = await answerAdmin(request);
    if (admin !== undefined) return admin;
    const body = answer(new URL(request.url));
    if (body === undefined) {
      return Response.json({ error: { code: "not-found", message: "Not found" } }, { status: 404 });
    }
    return Response.json(body);
  },
});
console.log(`Fixture API on http://127.0.0.1:${port}`);
