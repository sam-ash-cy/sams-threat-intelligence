import type { CategoryKind, CategoryListResponse, CategoryPageResponse } from "@sti/core";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const advisories = (n: number) => `${n} ${n === 1 ? "Advisory" : "Advisories"}`;

/** A Category's kind in a word or two, on its card. */
export const CATEGORY_KIND_LABELS: Record<CategoryKind, string> = {
  products: "Products",
  "advisory-filter": "Advisory filter",
  feed: "News feeds",
  directory: "Directory",
};

/**
 * The Products its page lists; for one with none of its own, those in the
 * Categories under it.
 */
export const shownProductCount = (c: { productCount: number; totalProductCount: number }) =>
  c.productCount || c.totalProductCount;

/**
 * The real count a card shows for its kind, or how many Categories it
 * holds when it has nothing of its own to count; null when there is neither.
 */
export function describeCategoryCount(
  category: Pick<
    CategoryListResponse["items"][number],
    "kind" | "productCount" | "totalProductCount" | "advisoryCount" | "linkCount" | "feedItemCount"
  >,
  childCount: number,
): string | null {
  const { kind, advisoryCount, linkCount, feedItemCount } = category;
  const products = shownProductCount(category);
  if (kind === "products" && products > 0) return plural(products, "Product");
  if (kind === "advisory-filter" && advisoryCount !== null) return advisories(advisoryCount);
  if (kind === "feed" && feedItemCount > 0) return plural(feedItemCount, "feed item");
  if (kind === "directory" && linkCount > 0) return plural(linkCount, "official link");
  if (childCount === 0) return null;
  return childCount === 1 ? "1 Category" : `${childCount} Categories`;
}

/** Has nothing of its own to list, only Categories under it, as most sections do. */
export function isOnlyAGroup(category: CategoryPageResponse): boolean {
  return (
    category.kind !== "feed" &&
    category.children.length > 0 &&
    category.products.length === 0 &&
    category.feeds.length === 0 &&
    category.filterRule === null &&
    // A directory's links are its own content; other kinds show links apart from the main list.
    (category.kind !== "directory" || category.links.length === 0)
  );
}

/**
 * The one Product a Category holds when that Product is all it has (no sub-Categories,
 * feeds, links or filter rule), so its page can go straight to the Product; else null.
 */
export function soleProductOf(category: CategoryPageResponse): string | null {
  const [only, ...more] = category.products;
  const nothingElse =
    category.kind === "products" &&
    more.length === 0 &&
    category.children.length === 0 &&
    category.feeds.length === 0 &&
    category.links.length === 0 &&
    category.filterRule === null;
  return nothingElse && only ? only.slug : null;
}

/** How a Category page is filled, said plainly. */
export function describeCategoryFill(category: CategoryPageResponse): string {
  if (isOnlyAGroup(category)) return "Grouped into the Categories below.";
  switch (category.kind) {
    case "products":
      return `${plural(category.products.length, "Product")}, with their advisories and news.`;
    case "advisory-filter":
      // The rule as saved, no more precise than it is.
      return category.filterRule === null
        ? "Advisories that pass a saved filter. This Category has no filter yet."
        : `${advisories(category.advisoryCount ?? 0)} from every Source with ${category.filterRule}.`;
    case "feed": {
      const publishers = [...new Set(category.feeds.map((f) => f.publisher))];
      return publishers.length === 0
        ? "News from its own feeds. It has none yet."
        : `News from ${plural(category.feeds.length, "feed")}: ${publishers.join(", ")}.`;
    }
    case "directory":
      return `Curated text and ${plural(category.links.length, "official link")}.`;
  }
}
