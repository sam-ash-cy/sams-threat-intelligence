import type { CategoryListResponse } from "@sti/core";

/**
 * The Categories to show at the top: the sections (ADR-0040), or, until a
 * taxonomy file adds sections, every Category with no parent.
 */
export function topLevelCategories(
  items: CategoryListResponse["items"],
): CategoryListResponse["items"] {
  const sections = items.filter((c) => c.section);
  return sections.length > 0 ? sections : items.filter((c) => c.parents.length === 0);
}
