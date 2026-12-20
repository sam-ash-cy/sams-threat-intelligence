import { Link } from "@tanstack/react-router";
import { useCategories } from "../api/api-queries.ts";
import { EmptyState, ErrorState, SkeletonRows } from "../ui/page-states.tsx";

/** `/categories`: a grid of Category cards (ADR-0016). */
export function CategoriesPage() {
  const categories = useCategories();
  // shortcut: cards show the Product count only; add 30-day counts and a sparkline when the API has them (ADR-0029).
  return (
    <div className="space-y-4">
      <h1 className="font-semibold text-2xl">Categories</h1>
      {categories.isPending && <SkeletonRows count={4} />}
      {categories.isError && (
        <ErrorState
          what="Categories"
          error={categories.error}
          onRetry={() => categories.refetch()}
        />
      )}
      {categories.data?.items.length === 0 && (
        <EmptyState>No Categories yet. The Admin adds them to the Catalog.</EmptyState>
      )}
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {categories.data?.items.map((c) => (
          <li key={c.slug}>
            <Link
              to="/categories/$slug"
              params={{ slug: c.slug }}
              className="block rounded-[6px] border border-hairline bg-surface p-4 hover:border-border"
            >
              <h2 className="font-medium">{c.name}</h2>
              <p className="text-text-secondary">
                {c.productCount} {c.productCount === 1 ? "Product" : "Products"}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
