import type { CategoryKind, CategoryPageResponse } from "@sti/core";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const advisories = (n: number) => `${n} ${n === 1 ? "Advisory" : "Advisories"}`;

/** What a card says a Category holds, from the list's fields (ADR-0039). */
export function describeCategoryCard(kind: CategoryKind, productCount: number): string {
  switch (kind) {
    case "products":
      return plural(productCount, "Product");
    case "advisory-filter":
      return "Advisories by filter";
    case "feed":
      return "News feeds";
    case "directory":
      return "Directory";
  }
}

/** How a Category page is filled, said plainly (ADR-0039). */
export function describeCategoryFill(category: CategoryPageResponse): string {
  switch (category.kind) {
    case "products":
      return `${plural(category.products.length, "Product")}, with their Advisories and Bulletins.`;
    case "advisory-filter":
      // The rule as saved, no more precise than it is (ADR-0041).
      return category.filterRule === null
        ? "Advisories that pass a saved filter. This Category has no filter yet."
        : `${advisories(category.advisoryCount ?? 0)} from every Source with ${category.filterRule}.`;
    case "feed": {
      const publishers = [...new Set(category.feeds.map((f) => f.publisher))];
      return publishers.length === 0
        ? "Bulletins from its own news feeds. It has none yet."
        : `Bulletins from ${plural(category.feeds.length, "feed")}: ${publishers.join(", ")}.`;
    }
    case "directory":
      return `Curated text and ${plural(category.links.length, "official link")}.`;
  }
}
