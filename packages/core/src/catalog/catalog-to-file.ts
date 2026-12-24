import type { Catalog, CategoryFeed } from "../domain/catalog.ts";
import type { Identifier } from "../domain/identifier.ts";
import { categoryHasContent } from "./check-category-rules.ts";

/** One catalog-file Identifier entry, e.g. `{ cpe: "cpe:2.3:a:php:php" }` (catalog/README.md). */
function identifierEntry(identifier: Exclude<Identifier, { kind: "keyword" }>): object {
  switch (identifier.kind) {
    case "package":
      return { package: { ecosystem: identifier.ecosystem, name: identifier.name } };
    case "cpe":
      return { cpe: identifier.cpe };
    case "wordpress-plugin":
    case "wordpress-theme":
      return { [identifier.kind]: identifier.slug };
    case "github-repo":
      return { "github-repo": identifier.repo };
    case "endoflife-date":
      return { "endoflife-date": identifier.product };
    case "cve-name":
      return { "cve-name": { vendor: identifier.vendor, product: identifier.product } };
  }
}

/** One Category feed in catalog-file shape, terms included when they were read. */
function feedEntry(feed: CategoryFeed): object {
  const { terms } = feed;
  return {
    url: feed.url,
    publisher: feed.publisher,
    "publisher-kind": feed.publisherKind,
    ...(terms !== null
      ? {
          terms: {
            "terms-url": terms.termsUrl,
            credit: terms.credit,
            store: terms.store,
            display: terms.display,
            redistribute: terms.redistribute,
            commercial: terms.commercial,
            logos: terms.logos,
            "reviewed-at": terms.reviewedAt,
            review: terms.review,
            ...(terms.caveats !== "" ? { caveats: terms.caveats } : {}),
          },
        }
      : {}),
  };
}

/**
 * A Catalog in catalog-file shape (catalog/README.md), the import and export
 * format (ADR-0036). `parseCatalog` reads it back to the same Catalog. Keys at
 * their default are left out, so an old-style Catalog writes an old-style file.
 */
export function catalogToFile(catalog: Catalog): Record<string, unknown> {
  const categoryName = new Map(catalog.categories.map((c) => [c.slug, c.name]));
  const nameOf = (slug: string) => categoryName.get(slug) ?? slug;
  const productCount = new Map<string, number>();
  for (const p of catalog.products) {
    for (const slug of p.categories) productCount.set(slug, (productCount.get(slug) ?? 0) + 1);
  }
  const hasActiveChild = new Set(
    catalog.categories
      .filter((c) => c.active === true)
      .flatMap((c) => c.parents.map((p) => p.slug)),
  );
  // `active` is written only to hide a Category that has content; left out, the import
  // follows the content, so a Category filled or emptied in the file follows suit.
  const hidden = (c: Catalog["categories"][number]) =>
    c.active === false &&
    (categoryHasContent(c, productCount.get(c.slug) ?? 0) || hasActiveChild.has(c.slug));
  return {
    ...(catalog.vendors.length > 0
      ? {
          vendors: catalog.vendors.map((v) => {
            const names = (kind: string) =>
              v.names.filter((n) => n.kind === kind).map((n) => n.value);
            const cpe = names("cpe-vendor");
            const cve = names("cve-vendor");
            return {
              name: v.name,
              slug: v.slug,
              ...(v.description !== null ? { description: v.description } : {}),
              ...(v.website !== null ? { website: v.website } : {}),
              ...(v.securityUrl !== null ? { "security-url": v.securityUrl } : {}),
              ...(cpe.length > 0 ? { "cpe-vendors": cpe } : {}),
              ...(cve.length > 0 ? { "cve-vendors": cve } : {}),
            };
          }),
        }
      : {}),
    categories: catalog.categories.map((c) => ({
      name: c.name,
      slug: c.slug,
      ...(c.watchAll.length > 0 ? { "watch-all": [...c.watchAll] } : {}),
      ...(c.kind !== "products" ? { kind: c.kind } : {}),
      // `parents: []` is written, not left out: left out, an import would keep other parents.
      ...(c.parents.length > 0 || (!c.section && c.keepsDatabaseParents !== true)
        ? { parents: c.parents.map((p) => ({ name: nameOf(p.slug), position: p.position })) }
        : {}),
      ...(c.related.length > 0 ? { related: c.related.map(nameOf) } : {}),
      ...(c.description !== null ? { description: c.description } : {}),
      ...(c.icon !== null ? { icon: c.icon } : {}),
      ...(c.seoTitle !== null ? { "seo-title": c.seoTitle } : {}),
      ...(c.seoDescription !== null ? { "seo-description": c.seoDescription } : {}),
      ...(hidden(c) ? { active: false } : {}),
      ...(c.featured ? { featured: true } : {}),
      ...(c.section ? { section: true } : {}),
      ...(c.filter !== null ? { filter: c.filter } : {}),
      ...(c.links.length > 0
        ? { links: c.links.map((l) => ({ label: l.label, url: l.url })) }
        : {}),
      ...(c.feeds.length > 0 ? { feeds: c.feeds.map(feedEntry) } : {}),
    })),
    products: catalog.products.map((p) => {
      const keywords = p.identifiers.flatMap((i) => (i.kind === "keyword" ? [i.keyword] : []));
      const identifiers = [
        ...p.identifiers.flatMap((i) => (i.kind === "keyword" ? [] : [identifierEntry(i)])),
        ...(keywords.length > 0 ? [{ keywords }] : []),
      ];
      return {
        name: p.name,
        slug: p.slug,
        ...(p.categories.length > 0 ? { categories: p.categories.map(nameOf) } : {}),
        ...(identifiers.length > 0 ? { identifiers } : {}),
        ...(p.feeds.length > 0 ? { feeds: [...p.feeds] } : {}),
        ...(p.vendor !== null ? { vendor: p.vendor } : {}),
        ...(p.description !== null ? { description: p.description } : {}),
        ...(p.website !== null ? { website: p.website } : {}),
      };
    }),
  };
}
