import { getRouteApi, Link } from "@tanstack/react-router";
import { useCategory } from "../api/api-queries.ts";
import { isNotFound } from "../api/read-api.ts";
import { advisoryListParams } from "../filters/advisory-filters.ts";
import { AdvisoryList, BulletinList } from "../ui/advisory-list.tsx";
import { FilterSidebar } from "../ui/filter-sidebar.tsx";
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
      <nav aria-label="Breadcrumbs" className="text-text-secondary">
        <Link to="/categories">Categories</Link> /{" "}
        <span aria-current="page">{category.data.name}</span>
      </nav>
      <h1 className="font-semibold text-2xl">{category.data.name}</h1>
      <ul aria-label="Products" className="flex flex-wrap gap-2">
        {category.data.products.map((p) => {
          const selected = filters.product === p.slug;
          return (
            <li key={p.slug}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() =>
                  navigate({ search: { tab, ...filters, product: selected ? undefined : p.slug } })
                }
                className="min-h-6 rounded-[6px] border border-hairline px-2 text-xs aria-pressed:border-text aria-pressed:bg-text aria-pressed:text-surface"
              >
                {p.name}
              </button>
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
