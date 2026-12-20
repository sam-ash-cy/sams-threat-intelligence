import { getRouteApi, Link } from "@tanstack/react-router";
import { useCategory } from "../api/api-queries.ts";
import { isNotFound } from "../api/read-api.ts";
import { advisoryListParams } from "../filters/advisory-filters.ts";
import { AdvisoryList, BulletinList } from "../ui/advisory-list.tsx";
import { ExternalLink } from "../ui/external-link.tsx";
import { FilterSidebar } from "../ui/filter-sidebar.tsx";
import { ErrorState, SkeletonRows } from "../ui/page-states.tsx";
import { PageTabs } from "../ui/page-tabs.tsx";
import { CategoryIcon } from "./category-icon.tsx";
import { describeCategoryFill } from "./describe-category-fill.ts";
import { NotFoundPage } from "./not-found-page.tsx";

const route = getRouteApi("/categories/$slug");

/**
 * `/categories/:slug`: what the Category is and how it is filled, then by kind
 * (ADR-0039): a products Category shows its Products as chips (one click
 * filters the list to it) and everything for those Products (ADR-0016). Links,
 * child and related Categories follow, for any kind.
 */
export function CategoryPage() {
  const { slug } = route.useParams();
  const category = useCategory(slug);

  if (category.isPending) return <SkeletonRows count={4} />;
  if (isNotFound(category.error)) return <NotFoundPage what="Category" />;
  if (category.isError)
    return (
      <ErrorState what="this Category" error={category.error} onRetry={() => category.refetch()} />
    );

  const c = category.data;
  const [parent] = c.parents;
  return (
    <div className="space-y-4">
      <nav aria-label="Breadcrumbs" className="text-text-secondary">
        <Link to="/categories">Categories</Link> /{" "}
        {parent !== undefined && (
          <>
            <Link to="/categories/$slug" params={{ slug: parent.slug }}>
              {parent.name}
            </Link>{" "}
            /{" "}
          </>
        )}
        <span aria-current="page">{c.name}</span>
      </nav>
      <h1 className="flex items-center gap-2 font-semibold text-2xl">
        <CategoryIcon name={c.icon} size={22} />
        {c.name}
      </h1>
      {/* shortcut: plain text; render Markdown-style links in descriptions when a Category needs them (ADR-0039). */}
      {c.description !== null && <p className="max-w-prose">{c.description}</p>}
      <p className="text-text-secondary">{describeCategoryFill(c)}</p>
      {(c.kind === "products" || c.products.length > 0) && (
        <ProductsOfCategory slug={slug} name={c.name} products={c.products} />
      )}
      {c.links.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-medium">Official links</h2>
          <ul className="space-y-1">
            {c.links.map((link) => (
              <li key={link.url}>
                <ExternalLink href={link.url}>{link.label}</ExternalLink>
              </li>
            ))}
          </ul>
        </section>
      )}
      <CategoryLinks title="In this Category" categories={c.children} />
      <CategoryLinks title="Related" categories={c.related} />
    </div>
  );
}

function CategoryLinks({
  title,
  categories,
}: {
  title: string;
  categories: readonly { slug: string; name: string }[];
}) {
  if (categories.length === 0) return null;
  return (
    <section className="space-y-2">
      <h2 className="font-medium">{title}</h2>
      <ul className="flex flex-wrap gap-2">
        {categories.map((c) => (
          <li key={c.slug}>
            <Link
              to="/categories/$slug"
              params={{ slug: c.slug }}
              className="inline-flex min-h-6 items-center rounded-[6px] border border-hairline px-2 text-xs hover:border-border"
            >
              {c.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A products Category's Products as chips, then their Advisories and Bulletins in tabs. */
function ProductsOfCategory({
  slug,
  name,
  products,
}: {
  slug: string;
  name: string;
  products: readonly { slug: string; name: string }[];
}) {
  const { tab = "advisories", ...filters } = route.useSearch();
  const navigate = route.useNavigate();
  const scoped = { ...filters, category: slug };
  const bulletinParams = new URLSearchParams(
    filters.product ? { product: filters.product } : { category: slug },
  );
  return (
    <>
      <ul aria-label="Products" className="flex flex-wrap gap-2">
        {products.map((p) => {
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
              empty={`No Advisories for ${name} match these filters.`}
            />
          </div>
        </div>
      ) : (
        <BulletinList params={bulletinParams} empty={`No Bulletins for ${name} yet.`} />
      )}
    </>
  );
}
