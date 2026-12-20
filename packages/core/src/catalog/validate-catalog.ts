import type { Catalog, Category, Product } from "../domain/catalog.ts";
import type { Identifier } from "../domain/identifier.ts";
import { describeIdentifier, identifierKey } from "../domain/identifier.ts";
import { slugify } from "../domain/slug.ts";
import { feedSourceId } from "../sources/adapters/product-feeds/product-feed-source.ts";
import { catalogFileSchema } from "./catalog-file-schema.ts";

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

  const categories: Category[] = [];
  const categoryByName = new Map<string, Category>();
  const categorySlugs = new Set<string>();
  parsed.data.categories.forEach((entry, index) => {
    const category: Category = {
      name: entry.name,
      slug: entry.slug ?? slugify(entry.name),
      watchAll: entry["watch-all"],
    };
    const where = `categories[${index}] "${entry.name}"`;
    if (category.slug === "") issues.push({ at: where, message: "needs a slug" });
    if (categoryByName.has(category.name)) {
      issues.push({ at: where, message: "duplicate Category name" });
    } else if (categorySlugs.has(category.slug)) {
      issues.push({ at: where, message: `duplicate Category slug "${category.slug}"` });
    }
    categoryByName.set(category.name, category);
    categorySlugs.add(category.slug);
    categories.push(category);
  });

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
      const category = categoryByName.get(name);
      if (category === undefined) {
        issues.push({
          at: at(index, entry.name, `categories[${i}]`),
          message: `unknown Category "${name}"; add it under categories first`,
        });
      } else if (!categorySlugsForProduct.includes(category.slug)) {
        categorySlugsForProduct.push(category.slug);
      }
    });

    // ADR-0005: keywords are only for a Product with no other Identifier.
    const kinds = new Set(entry.identifiers.map((i) => i.kind));
    if (kinds.has("keyword") && kinds.size > 1) {
      issues.push({
        at: at(index, entry.name, "identifiers"),
        message: "keywords are only allowed on a Product with no other Identifier (ADR-0005)",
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

    const feeds = [...new Set(entry.feeds)];
    for (const feed of feeds) {
      // Two spellings of one URL (`PHP.net`, `php.net`) are one feed Source, which serves one Product.
      const id = feedSourceId(feed);
      const owner = feedOwners.get(id);
      if (owner !== undefined) {
        issues.push({
          at: at(index, entry.name, "feeds"),
          message: `feed ${feed} already belongs to Product "${owner}"; a feed has one owner (ADR-0012)`,
        });
      }
      feedOwners.set(id, entry.name);
    }

    products.push({
      slug,
      name: entry.name,
      categories: categorySlugsForProduct,
      identifiers,
      feeds,
    });
  });

  if (issues.length > 0) throw new CatalogError(file, issues);
  return { categories, products };
}
