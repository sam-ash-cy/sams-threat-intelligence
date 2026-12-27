import { FIXED_PAGE_TITLES, type ProductListResponse } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useAllProducts, useCategories } from "../api/api-queries.ts";
import { CatalogueList } from "../ui/catalogue-list.tsx";
import { countText } from "../ui/count-text.ts";
import { DataTable, type TableColumn } from "../ui/data-table.tsx";
import { FollowButton } from "../ui/follow-button.tsx";
import { SuggestProductLink } from "../ui/hero-actions.tsx";
import { HeroArt } from "../ui/icons.tsx";
import { linkClass } from "../ui/link-class.ts";
import { ListSearchBox } from "../ui/list-search-box.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { EmptyState, QueryState, SkeletonRows } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { SeverityCounts } from "../ui/severity-counts.tsx";

const route = getRouteApi("/products");

type Product = ProductListResponse["items"][number];

/** `/products`: every tracked Product, with a name filter, panel and order in the URL. */
export function ProductsPage() {
  usePageTitle(FIXED_PAGE_TITLES["/products"]);
  const { q = "", ...view } = route.useSearch();
  const navigate = route.useNavigate();
  const products = useAllProducts();
  const categories = useCategories().data?.items.length;
  return (
    <>
      <PageHero
        eyebrow="Catalogue"
        title="Products"
        description="Every product this site tracks. Open one to see its advisories, fixes and news, or follow it."
        actions={<SuggestProductLink />}
        stats={[
          { label: "Products", value: countText(products.data?.items.length) },
          {
            label: "Vendors",
            value: countText(products.data?.vendorCount),
            link: { to: "/vendors" },
          },
          { label: "Categories", value: countText(categories), link: { to: "/categories" } },
        ]}
        art={<HeroArt glyph="box" />}
      >
        <ListSearchBox label="Filter products by name or vendor" />
      </PageHero>
      <QueryState query={products} what="the products" loading={<SkeletonRows />}>
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>No tracked products yet.</EmptyState>
          ) : (
            <CatalogueList
              noun="product"
              label="Products"
              items={items.map((p) => ({ ...p, detail: p.vendor }))}
              q={q}
              view={view}
              onChange={(next) => navigate({ search: { q: q || undefined, ...next } })}
            >
              {(rows) => (
                <DataTable
                  caption="Tracked products and their advisories"
                  columns={COLUMNS}
                  rows={rows}
                  rowKey={(p) => p.slug}
                />
              )}
            </CatalogueList>
          )
        }
      </QueryState>
    </>
  );
}

const COLUMNS: readonly TableColumn<Product>[] = [
  {
    label: "Product",
    rowHeader: true,
    cell: (p) => (
      <>
        <Link to="/products/$slug" params={{ slug: p.slug }} className={linkClass("name")}>
          {p.name}
        </Link>
        {p.vendor !== null && (
          <span className="block text-dense text-text-secondary md:hidden">{p.vendor}</span>
        )}
      </>
    ),
  },
  {
    label: "Vendor",
    className: "hidden md:table-cell",
    cell: (p) => <span className="text-text-secondary">{p.vendor ?? "–"}</span>,
  },
  {
    label: "Category",
    className: "hidden xl:table-cell",
    cell: (p) =>
      p.category === null ? (
        "–"
      ) : (
        <Link
          to="/categories/$slug"
          params={{ slug: p.category.slug }}
          className="text-text-secondary hover:underline"
        >
          {p.category.name}
        </Link>
      ),
  },
  {
    label: "Advisories by severity",
    cell: (p) => <SeverityCounts bySeverity={p.advisories.bySeverity} of={p.name} />,
  },
  {
    label: "Follow",
    hideLabel: true,
    className: "text-right",
    cell: (p) => <FollowButton slug={p.slug} name={p.name} shortcut={false} />,
  },
];
