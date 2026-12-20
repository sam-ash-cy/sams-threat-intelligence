import type { Category } from "../domain/catalog.ts";
import { MAX_CATEGORY_DEPTH } from "../domain/catalog.ts";

export interface CategoryTreeProblem {
  readonly slug: string;
  readonly message: string;
}

/**
 * Checks the Category tree is at most MAX_CATEGORY_DEPTH deep and has no
 * cycles (ADR-0039). `parentsOf` maps each Category's slug to its parents'
 * slugs; a slug with none is a top-level section. Run before anything is written.
 */
export function findCategoryTreeProblems(
  parentsOf: ReadonlyMap<string, readonly string[]>,
): CategoryTreeProblem[] {
  const problems: CategoryTreeProblem[] = [];
  const depth = new Map<string, number>();

  const depthOf = (slug: string, path: string[]): number => {
    const known = depth.get(slug);
    if (known !== undefined) return known;
    const start = path.indexOf(slug);
    if (start !== -1) {
      const cycle = [...path.slice(start), slug].join(" > ");
      problems.push({ slug, message: `parents form a cycle: ${cycle}` });
      return Number.POSITIVE_INFINITY;
    }
    path.push(slug);
    let deepest = 1;
    for (const parent of parentsOf.get(slug) ?? []) {
      deepest = Math.max(deepest, 1 + depthOf(parent, path));
    }
    path.pop();
    depth.set(slug, deepest);
    return deepest;
  };

  for (const slug of parentsOf.keys()) {
    const d = depthOf(slug, []);
    if (Number.isFinite(d) && d > MAX_CATEGORY_DEPTH) {
      problems.push({
        slug,
        message: `is ${d} levels deep; Categories nest at most ${MAX_CATEGORY_DEPTH} deep`,
      });
    }
  }
  return problems;
}

/**
 * A Category may be active only once it has something to show: a Product, a
 * filter, or directory text with at least one link (ADR-0039). The import
 * also counts an active child, so a section or group of Categories can show.
 * shortcut: Category feeds (ADR-0042) do not exist yet; count them here when they do.
 */
export function categoryHasContent(
  category: Pick<Category, "filter" | "description" | "links">,
  productCount: number,
): boolean {
  return (
    productCount > 0 ||
    category.filter !== null ||
    (category.description !== null && category.links.length > 0)
  );
}
