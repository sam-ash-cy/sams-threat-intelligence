import type { CategoryKind, CategoryPageResponse } from "@sti/core";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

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
    // shortcut: filters and Category feeds are not built yet (ADR-0041, ADR-0042); give the rule and counts once they are.
    case "advisory-filter":
      return "Advisories that pass a saved filter. The filtered list is coming soon.";
    case "feed":
      return "Bulletins from its own news feeds. The feed list is coming soon.";
    case "directory":
      return `Curated text and ${plural(category.links.length, "official link")}.`;
  }
}
