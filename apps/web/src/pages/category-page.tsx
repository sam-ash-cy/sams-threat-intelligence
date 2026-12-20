import { getRouteApi } from "@tanstack/react-router";
import { useCategory } from "../api/api-queries.ts";
import { isNotFound } from "../api/read-api.ts";
import { advisoryListParams } from "../filters/advisory-filters.ts";
import { AdvisoryList, BulletinList } from "../ui/advisory-list.tsx";
import { Breadcrumbs } from "../ui/breadcrumbs.tsx";
import { Chip } from "../ui/chip.tsx";
import { FilterSidebar } from "../ui/filter-sidebar.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { ErrorState, SkeletonRows } from "../ui/page-states.tsx";
import { PageTabs } from "../ui/page-tabs.tsx";
import { NotFoundPage } from "./not-found-page.tsx";

const route = getRouteApi("/categories/$slug");

/**
 * `/categories/:slug`: the Category's Products as chips (one click filters the
 * list to it) and everything for those Products (ADR-0016).
 */
export function CategoryPage() {
  const { slug } = route.useParams();
  const { tab = "advisories", ...filters } = route.useSearch();
  const navigate = route.useNavigate();
  const category = useCategory(slug);

  if (category.isPending) return <SkeletonRows count={4} />;
  if (isNotFound(category.error)) return <NotFoundPage what="Category" />;
  if (category.isError)
    return (
      <ErrorState what="this Category" error={category.error} onRetry={() => category.refetch()} />
    );

  const scoped = { ...filters, category: slug };
  const bulletinParams = new URLSearchParams(
    filters.product ? { product: filters.product } : { category: slug },
  );
  return (
    <div className="space-y-4">
      <Breadcrumbs
        items={[
          { label: "Categories", link: { to: "/categories" } },
          { label: category.data.name },
        ]}
      />
      <PageHeader title={category.data.name} />
      <ul aria-label="Products" className="flex flex-wrap gap-2">
        {category.data.products.map((p) => {
          const selected = filters.product === p.slug;
          return (
            <li key={p.slug}>
              <Chip
                pressed={selected}
                onClick={() =>
                  navigate({ search: { tab, ...filters, product: selected ? undefined : p.slug } })
                }
              >
                {p.name}
              </Chip>
            </li>
          );
        })}
      </ul>
      <PageTabs
        tabs={[
          { id: "advisories", label: "Advisories" },
          { id: "bulletins", label: "Bulletins" },
        ]}
        current={tab}
      />
      {tab === "advisories" ? (
        <div className="flex flex-col gap-6 md:flex-row">
          <FilterSidebar
            filters={filters}
            showCategory={false}
            onChange={(next) => navigate({ search: { ...next, tab } })}
          />
          <div className="min-w-0 flex-1">
            <AdvisoryList
              params={advisoryListParams(scoped)}
              empty={`No Advisories for ${category.data.name} match these filters.`}
            />
          </div>
        </div>
      ) : (
        <BulletinList
          params={bulletinParams}
          empty={`No Bulletins for ${category.data.name} yet.`}
        />
      )}
    </div>
  );
}
