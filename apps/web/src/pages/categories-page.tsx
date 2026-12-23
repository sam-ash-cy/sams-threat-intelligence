import type { CategoryListResponse } from "@sti/core";
import { Link } from "@tanstack/react-router";
import { useCategories } from "../api/api-queries.ts";
import { topLevelCategories } from "../api/top-level-categories.ts";
import { PageHeader } from "../ui/page-header.tsx";
import { EmptyState, QueryState, SkeletonCards } from "../ui/page-states.tsx";
import { CategoryIcon } from "./category-icon.tsx";
import { describeCategoryCard } from "./describe-category-fill.ts";

const GRID = "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4";

const childrenOf = (items: CategoryListResponse["items"], slug: string) =>
  items
    .flatMap((c) => c.parents.filter((p) => p.slug === slug).map((p) => ({ ...c, at: p.position })))
    .sort((a, b) => a.at - b.at || a.name.localeCompare(b.name));

/** `/categories`: the top-level Categories as cards, each with its children (ADR-0016, ADR-0040). */
export function CategoriesPage() {
  const categories = useCategories();
  // shortcut: cards show the Product count only; add 30-day counts and a sparkline when the API has them (ADR-0029).
  return (
    <div className="space-y-4">
      <PageHeader title="Categories" />
      <QueryState
        query={categories}
        what="Categories"
        loading={<SkeletonCards count={8} className={GRID} />}
      >
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>No Categories yet. The Admin adds them to the Catalog.</EmptyState>
          ) : (
            <ul className={`grid gap-3 ${GRID}`}>
              {topLevelCategories(items).map((c) => {
                const children = childrenOf(items, c.slug);
                return (
                  <li
                    key={c.slug}
                    className="rounded-control border border-hairline bg-surface hover:border-border"
                  >
                    <Link to="/categories/$slug" params={{ slug: c.slug }} className="block p-4">
                      <h2 className="flex items-center gap-2 font-medium">
                        <CategoryIcon name={c.icon} />
                        {c.name}
                      </h2>
                      <p className="text-text-secondary">
                        {describeCategoryCard(c.kind, c.productCount)}
                      </p>
                    </Link>
                    {children.length > 0 && (
                      <ul aria-label={`In ${c.name}`} className="space-y-1 px-4 pb-4 text-sm">
                        {children.map((child) => (
                          <li key={child.slug}>
                            <Link
                              to="/categories/$slug"
                              params={{ slug: child.slug }}
                              className="inline-flex min-h-target items-center hover:underline"
                            >
                              {child.name}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )
        }
      </QueryState>
    </div>
  );
}
