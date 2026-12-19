import type { Catalog, Category, Identifier, Product, WatchAllKind } from "@sti/core";
import { slugify } from "@sti/core";

/**
 * Test-data builders (ADR-0021). Every builder starts from a valid default, so a
 * test only states what it is about: `aProduct().withIdentifier(cpe("..."))`.
 */

let sequence = 0;
/** A unique suffix, so builders never collide inside one test file. */
export const nextId = (): number => {
  sequence += 1;
  return sequence;
};

export const pkg = (ecosystem: string, name: string): Identifier => ({
  kind: "package",
  ecosystem,
  name,
});
export const cpe = (value: string): Identifier => ({ kind: "cpe", cpe: value });
export const wordpressPlugin = (slug: string): Identifier => ({ kind: "wordpress-plugin", slug });
export const wordpressTheme = (slug: string): Identifier => ({ kind: "wordpress-theme", slug });
export const githubRepo = (repo: string): Identifier => ({ kind: "github-repo", repo });
export const cveName = (vendor: string, product: string): Identifier => ({
  kind: "cve-name",
  vendor,
  product,
});
export const keyword = (word: string): Identifier => ({ kind: "keyword", keyword: word });

export class CategoryBuilder {
  #name = `Category ${nextId()}`;
  #slug: string | undefined;
  #watchAll: WatchAllKind[] = [];

  named(name: string): this {
    this.#name = name;
    return this;
  }

  withSlug(slug: string): this {
    this.#slug = slug;
    return this;
  }

  /** Marks the Category to watch these kinds in full (ADR-0027). */
  watchingAll(...kinds: WatchAllKind[]): this {
    this.#watchAll = kinds;
    return this;
  }

  build(): Category {
    return {
      name: this.#name,
      slug: this.#slug ?? slugify(this.#name),
      watchAll: this.#watchAll,
    };
  }
}

export class ProductBuilder {
  #name = `Product ${nextId()}`;
  #slug: string | undefined;
  #watchAll: WatchAllKind[] = [];
  #categories: string[] = [];
  #identifiers: Identifier[] = [];
  #feeds: string[] = [];

  named(name: string): this {
    this.#name = name;
    return this;
  }

  withSlug(slug: string): this {
    this.#slug = slug;
    return this;
  }

  /** Category slugs or Categories. */
  inCategories(...categories: Array<string | Category>): this {
    this.#categories.push(...categories.map((c) => (typeof c === "string" ? c : c.slug)));
    return this;
  }

  withIdentifier(...identifiers: Identifier[]): this {
    this.#identifiers.push(...identifiers);
    return this;
  }

  withFeed(...urls: string[]): this {
    this.#feeds.push(...urls);
    return this;
  }

  build(): Product {
    return {
      name: this.#name,
      slug: this.#slug ?? slugify(this.#name),
      categories: [...this.#categories],
      identifiers: [...this.#identifiers],
      feeds: [...this.#feeds],
    };
  }
}

export class CatalogBuilder {
  #categories: Category[] = [];
  #products: Product[] = [];

  withCategory(...categories: Array<Category | CategoryBuilder>): this {
    this.#categories.push(...categories.map((c) => (c instanceof CategoryBuilder ? c.build() : c)));
    return this;
  }

  /** Adds Products, and any Category they reference that is not there yet. */
  withProduct(...products: Array<Product | ProductBuilder>): this {
    for (const p of products) {
      const product = p instanceof ProductBuilder ? p.build() : p;
      for (const slug of product.categories) {
        if (!this.#categories.some((c) => c.slug === slug)) {
          this.#categories.push({ slug, name: slug, watchAll: [] });
        }
      }
      this.#products.push(product);
    }
    return this;
  }

  build(): Catalog {
    return { categories: [...this.#categories], products: [...this.#products] };
  }

  /** The same Catalog in catalog-file shape, for parser and loader tests. */
  toFile(): Record<string, unknown> {
    const catalog = this.build();
    const nameOf = (slug: string) => catalog.categories.find((c) => c.slug === slug)?.name ?? slug;
    return {
      categories: catalog.categories.map((c) => ({
        name: c.name,
        slug: c.slug,
        ...(c.watchAll.length > 0 ? { "watch-all": c.watchAll } : {}),
      })),
      products: catalog.products.map((p) => ({
        name: p.name,
        slug: p.slug,
        categories: p.categories.map(nameOf),
        identifiers: p.identifiers.map(identifierToEntry),
        feeds: p.feeds,
      })),
    };
  }
}

function identifierToEntry(identifier: Identifier): Record<string, unknown> {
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
    case "cve-name":
      return { "cve-name": { vendor: identifier.vendor, product: identifier.product } };
    case "keyword":
      return { keywords: [identifier.keyword] };
  }
}

export const aCategory = (): CategoryBuilder => new CategoryBuilder();
export const aProduct = (): ProductBuilder => new ProductBuilder();
export const aCatalog = (): CatalogBuilder => new CatalogBuilder();
