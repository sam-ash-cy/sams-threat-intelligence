import { FIXED_PAGE_TITLES } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useAllProducts } from "../api/api-queries.ts";
import { AToZDirectory } from "../ui/a-to-z-directory.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { EmptyState, QueryState, SkeletonRows } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";

const route = getRouteApi("/products");

/** `/products`: every tracked Product, A to Z, with a name filter in the URL (ADR-0068). */
export function ProductsPage() {
  usePageTitle(FIXED_PAGE_TITLES["/products"]);
  const { q = "" } = route.useSearch();
  const navigate = route.useNavigate();
  const products = useAllProducts();
  return (
    <div className="space-y-4">
      <PageHeader title="Products">
        <p className="text-text-secondary">
          Every product this site tracks. Open one to see its advisories, fixes and news.
        </p>
      </PageHeader>
      <QueryState query={products} what="the products" loading={<SkeletonRows />}>
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>No tracked products yet. The Admin adds them to the Catalog.</EmptyState>
          ) : (
            <AToZDirectory
              items={items.map((p) => ({ slug: p.slug, name: p.name, detail: p.vendor }))}
              noun="products"
              filter={q}
              onFilterChange={(next) =>
                navigate({ search: { q: next || undefined }, replace: true })
              }
              link={(p) => (
                <Link to="/products/$slug" params={{ slug: p.slug }} className="text-accent">
                  {p.name}
                  {p.detail != null && p.detail !== p.name && (
                    <span className="text-text-secondary"> by {p.detail}</span>
                  )}
                </Link>
              )}
            />
          )
        }
      </QueryState>
    </div>
  );
}
