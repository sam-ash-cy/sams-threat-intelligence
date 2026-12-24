import { FIXED_PAGE_TITLES } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useAllVendors } from "../api/api-queries.ts";
import { AToZDirectory } from "../ui/a-to-z-directory.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { EmptyState, QueryState, SkeletonRows } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";

const route = getRouteApi("/vendors");

const productCount = (n: number) => (n === 1 ? "1 product" : `${n} products`);

/** `/vendors`: every Vendor of a tracked Product, A to Z, with a name filter in the URL (ADR-0068). */
export function VendorsPage() {
  usePageTitle(FIXED_PAGE_TITLES["/vendors"]);
  const { q = "" } = route.useSearch();
  const navigate = route.useNavigate();
  const vendors = useAllVendors();
  return (
    <div className="space-y-4">
      <PageHeader title="Vendors">
        <p className="text-text-secondary">
          The companies and projects behind the tracked products.
        </p>
      </PageHeader>
      <QueryState query={vendors} what="the vendors" loading={<SkeletonRows />}>
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>No vendors yet. The Admin adds them to the Catalog.</EmptyState>
          ) : (
            <AToZDirectory
              items={items.map((v) => ({
                slug: v.slug,
                name: v.name,
                detail: productCount(v.productSlugs.length),
              }))}
              noun="vendors"
              filter={q}
              onFilterChange={(next) =>
                navigate({ search: { q: next || undefined }, replace: true })
              }
              link={(v) => (
                <Link to="/vendors/$slug" params={{ slug: v.slug }} className="text-accent">
                  {v.name}
                  <span className="text-text-secondary"> ({v.detail})</span>
                </Link>
              )}
            />
          )
        }
      </QueryState>
    </div>
  );
}
