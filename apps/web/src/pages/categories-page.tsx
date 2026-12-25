import type { CategoryListResponse } from "@sti/core";
import { FIXED_PAGE_TITLES } from "@sti/core";
import { Link } from "@tanstack/react-router";
import { useCategories } from "../api/api-queries.ts";
import { topLevelCategories } from "../api/top-level-categories.ts";
import { CategoryCard } from "../ui/category-card.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { EmptyState, QueryState, SkeletonCards } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";

const GRID = "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4";

const childrenOf = (items: CategoryListResponse["items"], slug: string) =>
  items
    .flatMap((c) => c.parents.filter((p) => p.slug === slug).map((p) => ({ ...c, at: p.position })))
    .sort((a, b) => a.at - b.at || a.name.localeCompare(b.name));

/** `/categories`: the sections as cards, each opening to its children (ADR-0040, ADR-0059). */
export function CategoriesPage() {
  usePageTitle(FIXED_PAGE_TITLES["/categories"]);
  const categories = useCategories();
  return (
    <div className="space-y-4">
      <PageHeader title="Categories">
        <p className="max-w-prose text-text-secondary">
          Products grouped by what they do, and advisories grouped by kind of weakness. Looking for
          a package registry such as npm or PyPI? See{" "}
          <Link to="/ecosystems" className="text-accent underline underline-offset-2">
            package ecosystems
          </Link>
          .
        </p>
      </PageHeader>
      <QueryState
        query={categories}
        what="Categories"
        loading={<SkeletonCards count={8} className={GRID} />}
      >
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>No Categories yet. The Admin adds them to the Catalog.</EmptyState>
          ) : (
            <ul className={`grid items-start gap-3 ${GRID}`}>
              {topLevelCategories(items).map((c) => (
                <CategoryCard key={c.slug} category={c} subcategories={childrenOf(items, c.slug)} />
              ))}
            </ul>
          )
        }
      </QueryState>
    </div>
  );
}
