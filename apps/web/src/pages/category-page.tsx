import type { CategoryPageResponse } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useCategory } from "../api/api-queries.ts";
import { advisoryListParams } from "../filters/advisory-filters.ts";
import { BulletinList } from "../ui/advisory-list.tsx";
import { Breadcrumbs } from "../ui/breadcrumbs.tsx";
import { Chip } from "../ui/chip.tsx";
import { ExternalLink } from "../ui/external-link.tsx";
import { FilteredAdvisoryList } from "../ui/filtered-advisory-list.tsx";
import { FixFirstList } from "../ui/fix-first-list.tsx";
import { EmptyState, QueryState, SkeletonPage } from "../ui/page-states.tsx";
import { PageTabs } from "../ui/page-tabs.tsx";
import { CategoryIcon } from "./category-icon.tsx";
import { describeCategoryFill } from "./describe-category-fill.ts";
import { NotFoundPage } from "./not-found-page.tsx";

const route = getRouteApi("/categories/$slug");

/**
 * `/categories/:slug`: what the Category is and how it is filled, then by kind
 * (ADR-0039): a products Category shows its Products as chips (one click
 * filters the list to it) and everything for those Products (ADR-0016); an
 * advisory-filter Category lists the Advisories its filter passes. A Category
 * with feeds of its own shows their news (ADR-0042). Links, child and related
 * Categories follow, for any kind.
 */
export function CategoryPage() {
  const { slug } = route.useParams();
  const category = useCategory(slug);

  return (
    <QueryState
      query={category}
      what="this Category"
      loading={<SkeletonPage />}
      notFound={<NotFoundPage what="Category" />}
    >
      {(c) => <CategoryDetails category={c} />}
    </QueryState>
  );
}

function CategoryDetails({ category: c }: { category: CategoryPageResponse }) {
  const { slug } = c;
  const [parent] = c.parents;
  return (
    <div className="space-y-4">
      <Breadcrumbs
        items={[
          { label: "Categories", link: { to: "/categories" } },
          parent !== undefined && {
            label: parent.name,
            link: { to: "/categories/$slug", params: { slug: parent.slug } },
          },
          { label: c.name },
        ]}
      />
      <h1 className="flex items-center gap-2 font-semibold text-2xl">
        <CategoryIcon name={c.icon} size={22} />
        {c.name}
      </h1>
      {/* shortcut: plain text; render Markdown-style links in descriptions when a Category needs them (ADR-0039). */}
      {c.description !== null && <p className="max-w-prose">{c.description}</p>}
      <p className="text-text-secondary">{describeCategoryFill(c)}</p>
      {c.kind === "advisory-filter" && c.filterRule !== null ? (
        <AdvisoriesOfFilter slug={slug} name={c.name} />
      ) : (
        (c.kind === "products" || c.products.length > 0) && (
          <ProductsOfCategory slug={slug} name={c.name} products={c.products} />
        )
      )}
      {/* A products Category's Bulletins tab already holds its feeds' news. */}
      {c.kind !== "products" && c.feeds.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-medium">News</h2>
          <BulletinList
            params={new URLSearchParams({ category: slug })}
            empty={`No news in ${c.name} yet.`}
          />
        </section>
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
              className="inline-flex min-h-target items-center rounded-control border border-hairline px-2 text-xs hover:border-border"
            >
              {c.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * An advisory-filter Category's Advisories, newest first, with the shared
 * filters on top (ADR-0041), and Fix this first over them (ADR-0047).
 */
function AdvisoriesOfFilter({ slug, name }: { slug: string; name: string }) {
  const { tab = "advisories", ...filters } = route.useSearch();
  const navigate = route.useNavigate();
  return (
    <>
      <PageTabs
        tabs={[
          { id: "advisories", label: "Advisories" },
          { id: "fix-first", label: "Fix this first" },
        ]}
        current={tab}
      />
      {tab === "fix-first" ? (
        <FixFirstList
          params={new URLSearchParams({ category: slug })}
          empty={`No Advisories in ${name} affect a Product in the Catalog yet.`}
        />
      ) : (
        <FilteredAdvisoryList
          filters={filters}
          showCategory={false}
          onChange={(next) => navigate({ search: { ...next, tab } })}
          params={advisoryListParams({ ...filters, category: slug })}
          empty={`No Advisories in ${name} match these filters.`}
        />
      )}
    </>
  );
}

/** A products Category's Products as chips, then their Advisories, Fix this first and Bulletins in tabs. */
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
  // A pressed chip narrows every tab to that Product.
  const scopeParams = () =>
    new URLSearchParams(filters.product ? { product: filters.product } : { category: slug });
  return (
    <>
      {products.length === 0 && <EmptyState>No Products in this Category yet.</EmptyState>}
      <ul aria-label="Products" className="flex flex-wrap gap-2">
        {products.map((p) => {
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
          { id: "fix-first", label: "Fix this first" },
          { id: "bulletins", label: "Bulletins" },
        ]}
        current={tab}
      />
      {tab === "advisories" && (
        <FilteredAdvisoryList
          filters={filters}
          showCategory={false}
          onChange={(next) => navigate({ search: { ...next, tab } })}
          params={advisoryListParams(scoped)}
          empty={`No Advisories for ${name} match these filters.`}
        />
      )}
      {tab === "fix-first" && (
        <FixFirstList params={scopeParams()} empty={`No Advisories for ${name} yet.`} />
      )}
      {tab === "bulletins" && (
        <BulletinList params={scopeParams()} empty={`No Bulletins for ${name} yet.`} />
      )}
    </>
  );
}
