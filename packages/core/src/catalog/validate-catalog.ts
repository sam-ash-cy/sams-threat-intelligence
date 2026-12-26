import type {
  Catalog,
  Category,
  CategoryFeed,
  Product,
  ProductFeed,
  Vendor,
  VendorName,
} from "../domain/catalog.ts";
import { vendorNameKey } from "../domain/catalog.ts";
import type { Identifier } from "../domain/identifier.ts";
import { describeIdentifier, identifierKey, replacesKeywords } from "../domain/identifier.ts";
import { slugify } from "../domain/slug.ts";
import { feedSourceId } from "../sources/adapters/product-feeds/product-feed-source.ts";
import { blocksCommercialUse } from "../sources/source-terms.ts";
import { catalogFileSchema } from "./catalog-file-schema.ts";
import { findCategoryTreeProblems } from "./check-category-rules.ts";

export interface CatalogIssue {
  /** Where the problem is, e.g. `products[2] "Elementor" > identifiers[0] > cpe`. */
  readonly at: string;
  readonly message: string;
}

/** Thrown when a catalog file is not valid. Lists every problem, not just the first. */
export class CatalogError extends Error {
  readonly file: string;
  readonly issues: readonly CatalogIssue[];

  constructor(file: string, issues: readonly CatalogIssue[]) {
    const lines = issues.map((i) => `  - ${i.at}: ${i.message}`);
    super(
      `${file}: ${issues.length} problem${issues.length === 1 ? "" : "s"} in catalog\n${lines.join("\n")}`,
    );
    this.name = "CatalogError";
    this.file = file;
    this.issues = issues;
  }
}

type PathSegment = PropertyKey;

/** Renders a zod path, naming the Product or Category so the entry is easy to find. */
function describePath(path: readonly PathSegment[], raw: unknown): string {
  if (path.length === 0) return "(file)";
  const parts: string[] = [];
  let node: unknown = raw;
  for (const segment of path) {
    if (typeof segment === "number") {
      const last = parts.pop() ?? "";
      node = Array.isArray(node) ? node[segment] : undefined;
      const name =
        node !== null && typeof node === "object" && "name" in node && typeof node.name === "string"
          ? ` "${node.name}"`
          : "";
      parts.push(`${last}[${segment}]${name}`);
    } else {
      const key = String(segment);
      parts.push(key);
      node =
        node !== null && typeof node === "object"
          ? (node as Record<string, unknown>)[key]
          : undefined;
    }
  }
  return parts.join(" > ");
}

/** Two Categories listing one feed must give it the same publisher and terms. */
const sameFeedSettings = (a: CategoryFeed, b: CategoryFeed) =>
  a.publisher === b.publisher &&
  a.publisherKind === b.publisherKind &&
  JSON.stringify(a.terms) === JSON.stringify(b.terms);

/** Validates already-parsed YAML/JSON data and returns the Catalog. */
export function parseCatalog(raw: unknown, file = "<catalog>"): Catalog {
  const parsed = catalogFileSchema.safeParse(raw ?? {});
  if (!parsed.success) {
    throw new CatalogError(
      file,
      parsed.error.issues.map((issue) => ({
        at: describePath(issue.path, raw),
        message: issue.message,
      })),
    );
  }

  const issues: CatalogIssue[] = [];
  const at = (index: number, name: string, field?: string) =>
    `products[${index}] "${name}"${field === undefined ? "" : ` > ${field}`}`;

  const vendors: Vendor[] = [];
  const vendorNames = new Map<string, string>();
  const vendorSlugs = new Map<string, string>();
  const nameOwners = new Map<string, string>();
  parsed.data.vendors.forEach((entry, index) => {
    const slug = entry.slug ?? slugify(entry.name);
    const where = `vendors[${index}] "${entry.name}"`;
    if (slug === "") issues.push({ at: where, message: "needs a slug" });
    if (vendorNames.has(entry.name)) {
      issues.push({ at: where, message: "duplicate Vendor name" });
    } else if (vendorSlugs.has(slug)) {
      issues.push({ at: where, message: `duplicate Vendor slug "${slug}"` });
    }
    vendorNames.set(entry.name, slug);
    vendorSlugs.set(slug, entry.name);
    const names: VendorName[] = [];
    const seen = new Set<string>();
    const wanted: VendorName[] = [
      ...entry["cpe-vendors"].map((value) => ({ kind: "cpe-vendor" as const, value })),
      ...entry["cve-vendors"].map((value) => ({ kind: "cve-vendor" as const, value })),
    ];
    for (const name of wanted) {
      const key = `${name.kind}\u0000${vendorNameKey(name)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      // One outside name, one Vendor: otherwise catalog:gaps could not say whose it is.
      const owner = nameOwners.get(key);
      if (owner !== undefined) {
        issues.push({
          at: `${where} > ${name.kind}s`,
          message: `${name.kind} "${name.value}" already belongs to Vendor "${owner}"`,
        });
      }
      nameOwners.set(key, entry.name);
      names.push(name);
    }
    vendors.push({
      slug,
      name: entry.name,
      description: entry.description ?? null,
      website: entry.website ?? null,
      securityUrl: entry["security-url"] ?? null,
      names,
    });
  });

  // One feed URL is one Source: Categories may share it if they describe it alike.
  const categoryFeedOwners = new Map<string, { category: string; feed: CategoryFeed }>();
  const categories: Category[] = [];
  let sectionsSeen = 0;
  const categoryByName = new Map<string, Category>();
  const categorySlugs = new Set<string>();
  const whereCategory = (index: number, name: string) => `categories[${index}] "${name}"`;
  parsed.data.categories.forEach((entry, index) => {
    const slug = entry.slug ?? slugify(entry.name);
    const where = whereCategory(index, entry.name);
    if (slug === "") issues.push({ at: where, message: "needs a slug" });
    if (categoryByName.has(entry.name)) {
      issues.push({ at: where, message: "duplicate Category name" });
    } else if (categorySlugs.has(slug)) {
      issues.push({ at: where, message: `duplicate Category slug "${slug}"` });
    }
    // Watch-all and filters belong to one kind each.
    if (entry.kind !== "products" && entry["watch-all"].length > 0) {
      issues.push({
        at: `${where} > watch-all`,
        message: "only a products Category can watch all",
      });
    }
    if (!entry.section && entry.position !== undefined) {
      issues.push({ at: `${where} > position`, message: "only a section has a position" });
    }
    if (entry.kind !== "advisory-filter" && entry.filter !== undefined) {
      issues.push({
        at: `${where} > filter`,
        message: "only an advisory-filter Category has a filter",
      });
    }
    const feeds: CategoryFeed[] = [];
    const ownFeeds = new Set<string>();
    entry.feeds.forEach((raw, i) => {
      const feed: CategoryFeed = {
        url: raw.url,
        publisher: raw.publisher,
        publisherKind: raw["publisher-kind"],
        terms: raw.terms ?? null,
      };
      const feedAt = `${where} > feeds[${i}]`;
      const id = feedSourceId(feed.url);
      if (ownFeeds.has(id)) {
        issues.push({ at: feedAt, message: `feed ${feed.url} is listed twice` });
        return;
      }
      ownFeeds.add(id);
      if (feed.terms !== null && blocksCommercialUse(feed.terms)) {
        issues.push({
          at: `${feedAt} > terms`,
          message: `commercial use is ${feed.terms.commercial}; such feeds are left out unless their owner agrees in writing`,
        });
      }
      const earlier = categoryFeedOwners.get(id);
      if (earlier !== undefined && !sameFeedSettings(earlier.feed, feed)) {
        issues.push({
          at: feedAt,
          message: `feed ${feed.url} is also listed by Category "${earlier.category}" with another publisher or terms; one feed has one description`,
        });
      }
      categoryFeedOwners.set(id, { category: entry.name, feed });
      feeds.push(feed);
    });
    const category: Category = {
      name: entry.name,
      slug,
      watchAll: entry["watch-all"],
      kind: entry.kind,
      description: entry.description ?? null,
      icon: entry.icon ?? null,
      seoTitle: entry["seo-title"] ?? null,
      seoDescription: entry["seo-description"] ?? null,
      // The import settles a left-out `active`, counting Products already in the database too.
      active: entry.active ?? null,
      featured: entry.featured,
      section: entry.section,
      position: entry.section ? (entry.position ?? sectionsSeen) : 0,
      filter: entry.filter ?? null,
      links: entry.links,
      feeds,
      parents: [],
      related: [],
      ...(entry.parents === undefined && !entry.section ? { keepsDatabaseParents: true } : {}),
      ...(entry.related === undefined ? { keepsDatabaseRelated: true } : {}),
    };
    if (entry.section) sectionsSeen++;
    categoryByName.set(category.name, category);
    categorySlugs.add(category.slug);
    categories.push(category);
  });

  // Parents, related Categories and a Product's Categories are named. A name
  // the file does not declare refers to a Category already in the database by
  // its slug (made from the name); the import refuses it if there is none.
  const slugOfCategory = (name: string, at: string): string | undefined => {
    const found = categoryByName.get(name);
    if (found !== undefined) return found.slug;
    const slug = slugify(name);
    if (slug === "") issues.push({ at, message: `Category "${name}" needs a slug` });
    return slug === "" ? undefined : slug;
  };
  const linked = parsed.data.categories.map((entry, index) => {
    const where = whereCategory(index, entry.name);
    const parents = new Map<string, number>();
    (entry.parents ?? []).forEach((parent, i) => {
      const slug = slugOfCategory(parent.name, `${where} > parents[${i}]`);
      if (slug !== undefined && !parents.has(slug)) parents.set(slug, parent.position);
    });
    if (entry.section && (entry.parents ?? []).length > 0) {
      issues.push({ at: `${where} > parents`, message: "a section has no parent" });
    }
    const related = new Set<string>();
    (entry.related ?? []).forEach((name, i) => {
      const slug = slugOfCategory(name, `${where} > related[${i}]`);
      if (slug === categories[index]?.slug) {
        issues.push({
          at: `${where} > related[${i}]`,
          message: "a Category is not related to itself",
        });
      } else if (slug !== undefined) related.add(slug);
    });
    return {
      parents: [...parents].map(([slug, position]) => ({ slug, position })),
      related: [...related],
    };
  });
  for (const problem of findCategoryTreeProblems(
    new Map(categories.map((c, i) => [c.slug, linked[i]?.parents.map((p) => p.slug) ?? []])),
  )) {
    const index = categories.findIndex((c) => c.slug === problem.slug);
    issues.push({
      at: whereCategory(index, categories[index]?.name ?? ""),
      message: problem.message,
    });
  }

  const products: Product[] = [];
  const productSlugs = new Map<string, string>();
  const identifierOwners = new Map<string, string>();
  const feedOwners = new Map<string, string>();
  parsed.data.products.forEach((entry, index) => {
    const slug = entry.slug ?? slugify(entry.name);
    if (slug === "") issues.push({ at: at(index, entry.name), message: "needs a slug" });
    const clash = productSlugs.get(slug);
    if (clash !== undefined) {
      issues.push({
        at: at(index, entry.name),
        message: `slug "${slug}" is already used by Product "${clash}"`,
      });
    }
    productSlugs.set(slug, entry.name);

    const categorySlugsForProduct: string[] = [];
    entry.categories.forEach((name, i) => {
      const slug = slugOfCategory(name, at(index, entry.name, `categories[${i}]`));
      if (slug !== undefined && !categorySlugsForProduct.includes(slug)) {
        categorySlugsForProduct.push(slug);
      }
    });

    // Keywords are only for a Product with no other Identifier.
    const kinds = new Set(entry.identifiers.map((i) => i.kind));
    if (kinds.has("keyword") && [...kinds].some(replacesKeywords)) {
      issues.push({
        at: at(index, entry.name, "identifiers"),
        message: "keywords are only allowed on a Product with no other Identifier",
      });
    }

    const seen = new Map<string, Identifier>();
    const identifiers = entry.identifiers.filter((identifier) => {
      const key = `${identifier.kind}\u0000${identifierKey(identifier)}`;
      const earlier = seen.get(key);
      if (earlier !== undefined) {
        // The same entry twice is harmless; two different entries that normalise
        // to one key would silently lose one, so that is an error.
        if (JSON.stringify(earlier) !== JSON.stringify(identifier)) {
          issues.push({
            at: at(index, entry.name, "identifiers"),
            message: `${describeIdentifier(identifier)} is the same as ${describeIdentifier(earlier)} after normalising; keep one`,
          });
        }
        return false;
      }
      seen.set(key, identifier);
      if (identifier.kind !== "keyword") {
        const owner = identifierOwners.get(key);
        if (owner !== undefined) {
          issues.push({
            at: at(index, entry.name, "identifiers"),
            message: `${describeIdentifier(identifier)} already belongs to Product "${owner}"`,
          });
        }
        identifierOwners.set(key, entry.name);
      }
      return true;
    });

    // Two names would mix two products' cycles in one unlabelled table.
    if (identifiers.filter((i) => i.kind === "endoflife-date").length > 1) {
      issues.push({
        at: at(index, entry.name, "identifiers"),
        message: "a Product may have only one endoflife-date Identifier",
      });
    }

    const feeds: ProductFeed[] = [];
    for (const raw of entry.feeds) {
      const feed: ProductFeed =
        typeof raw === "string"
          ? { url: raw, publisher: null, publisherKind: null, terms: null }
          : {
              url: raw.url,
              publisher: raw.publisher ?? null,
              publisherKind: raw["publisher-kind"] ?? null,
              terms: raw.terms ?? null,
            };
      // The same entry twice is one feed; the same URL described two ways is a mistake.
      const earlier = feeds.find((f) => f.url === feed.url);
      if (earlier !== undefined) {
        if (JSON.stringify(earlier) !== JSON.stringify(feed)) {
          issues.push({
            at: at(index, entry.name, "feeds"),
            message: `feed ${feed.url} is listed twice, described two ways; one feed has one description`,
          });
        }
        continue;
      }
      feeds.push(feed);
      if (feed.terms !== null && blocksCommercialUse(feed.terms)) {
        issues.push({
          at: at(index, entry.name, "feeds"),
          message: `feed ${feed.url}: commercial use is ${feed.terms.commercial}; such feeds are left out unless their owner agrees in writing`,
        });
      }
      // Two spellings of one URL (`PHP.net`, `php.net`) are one feed Source, which serves one Product.
      const id = feedSourceId(feed.url);
      const owner = feedOwners.get(id);
      if (owner !== undefined) {
        issues.push({
          at: at(index, entry.name, "feeds"),
          message: `feed ${feed.url} already belongs to Product "${owner}"; a feed has one owner`,
        });
      }
      feedOwners.set(id, entry.name);
      const category = categoryFeedOwners.get(id)?.category;
      if (category !== undefined) {
        issues.push({
          at: at(index, entry.name, "feeds"),
          message: `feed ${feed.url} already belongs to Category "${category}"; a feed is owned by Products or Categories, never both`,
        });
      }
    }

    products.push({
      slug,
      name: entry.name,
      categories: categorySlugsForProduct,
      identifiers,
      feeds,
      // A Vendor not in this file must already be in the database; the import checks.
      vendor: entry.vendor ?? null,
      description: entry.description ?? null,
      website: entry.website ?? null,
    });
  });

  if (issues.length > 0) throw new CatalogError(file, issues);
  return {
    categories: categories.map((c, i) => ({ ...c, ...linked[i] })),
    products,
    vendors,
  };
}
