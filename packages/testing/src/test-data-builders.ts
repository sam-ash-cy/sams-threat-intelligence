import type {
  Catalog,
  Category,
  CategoryFeed,
  CategoryKind,
  CategoryLink,
  CategoryParent,
  Identifier,
  Product,
  ProductFeed,
  Vendor,
  VendorName,
  WatchAllKind,
} from "@sti/core";
import { catalogToFile, slugify } from "@sti/core";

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
  #kind: CategoryKind = "products";
  #parents: CategoryParent[] = [];
  #description: string | null = null;
  #links: CategoryLink[] = [];
  #active: boolean | null = null;
  #section = false;
  #feeds: CategoryFeed[] = [];

  named(name: string): this {
    this.#name = name;
    return this;
  }

  withSlug(slug: string): this {
    this.#slug = slug;
    return this;
  }

  ofKind(kind: CategoryKind): this {
    this.#kind = kind;
    return this;
  }

  /** Puts the Category under a parent (a slug or a Category), at a position among its children. */
  under(parent: string | Category, position = 0): this {
    this.#parents.push({ slug: typeof parent === "string" ? parent : parent.slug, position });
    return this;
  }

  /** Directory text and links (ADR-0039). */
  describedAs(description: string, ...links: CategoryLink[]): this {
    this.#description = description;
    this.#links = links;
    return this;
  }

  /** A top-level section of the navigation (ADR-0040). */
  asSection(): this {
    this.#section = true;
    return this;
  }

  /** Left unset, the import makes the Category active once it has content (ADR-0039). */
  active(active = true): this {
    this.#active = active;
    return this;
  }

  /** Feeds the Category owns (ADR-0042); terms left out get the conservative default. */
  withFeeds(...feeds: CategoryFeed[]): this {
    this.#feeds = feeds;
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
      kind: this.#kind,
      description: this.#description,
      icon: null,
      seoTitle: null,
      seoDescription: null,
      active: this.#active,
      featured: false,
      section: this.#section,
      filter: null,
      links: this.#links,
      feeds: this.#feeds,
      parents: this.#parents,
      related: [],
    };
  }
}

export class ProductBuilder {
  #name = `Product ${nextId()}`;
  #slug: string | undefined;
  #watchAll: WatchAllKind[] = [];
  #categories: string[] = [];
  #identifiers: Identifier[] = [];
  #feeds: ProductFeed[] = [];
  #vendor: string | null = null;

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

  /** A feed URL, or a feed with its publisher, kind and terms (ADR-0042). */
  withFeed(...feeds: Array<string | ProductFeed>): this {
    this.#feeds.push(
      ...feeds.map((f) =>
        typeof f === "string" ? { url: f, publisher: null, publisherKind: null, terms: null } : f,
      ),
    );
    return this;
  }

  /** A Vendor slug or Vendor (ADR-0060). */
  byVendor(vendor: string | Vendor): this {
    this.#vendor = typeof vendor === "string" ? vendor : vendor.slug;
    return this;
  }

  build(): Product {
    return {
      name: this.#name,
      slug: this.#slug ?? slugify(this.#name),
      categories: [...this.#categories],
      identifiers: [...this.#identifiers],
      feeds: [...this.#feeds],
      vendor: this.#vendor,
      description: null,
      website: null,
    };
  }
}

export class VendorBuilder {
  #name = `Vendor ${nextId()}`;
  #slug: string | undefined;
  #names: VendorName[] = [];

  named(name: string): this {
    this.#name = name;
    return this;
  }

  withSlug(slug: string): this {
    this.#slug = slug;
    return this;
  }

  /** Its names in CPEs (`cpe-vendor`) and CVE records (`cve-vendor`). */
  knownAs(...names: VendorName[]): this {
    this.#names.push(...names);
    return this;
  }

  build(): Vendor {
    return {
      name: this.#name,
      slug: this.#slug ?? slugify(this.#name),
      description: null,
      website: null,
      securityUrl: null,
      names: [...this.#names],
    };
  }
}

export class CatalogBuilder {
  #categories: Category[] = [];
  #products: Product[] = [];
  #vendors: Vendor[] = [];

  withVendor(...vendors: Array<Vendor | VendorBuilder>): this {
    this.#vendors.push(...vendors.map((v) => (v instanceof VendorBuilder ? v.build() : v)));
    return this;
  }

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
          this.#categories.push(new CategoryBuilder().named(slug).withSlug(slug).build());
        }
      }
      this.#products.push(product);
    }
    return this;
  }

  build(): Catalog {
    return {
      categories: [...this.#categories],
      products: [...this.#products],
      vendors: [...this.#vendors],
    };
  }

  /** The same Catalog in catalog-file shape, for parser and loader tests. */
  toFile(): Record<string, unknown> {
    return catalogToFile(this.build());
  }
}

export const aCategory = (): CategoryBuilder => new CategoryBuilder();
export const aProduct = (): ProductBuilder => new ProductBuilder();
export const aCatalog = (): CatalogBuilder => new CatalogBuilder();
export const aVendor = (): VendorBuilder => new VendorBuilder();
