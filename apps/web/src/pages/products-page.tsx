import { FIXED_PAGE_TITLES, type ProductListResponse } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useAllProducts, useAllVendors, useCategories } from "../api/api-queries.ts";
import { buttonClass } from "../ui/button.tsx";
import { Card } from "../ui/card.tsx";
import { DirectoryPanel, type DirectoryView, NoNameMatch } from "../ui/directory-panel.tsx";
import { filterEntries, letterOf, lettersIn } from "../ui/filter-by-name.ts";
import { FollowButton } from "../ui/follow-button.tsx";
import { HeroArt, PlusIcon } from "../ui/icons.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { EmptyState, QueryState, SkeletonRows } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { Pager } from "../ui/pager.tsx";
import { SearchInput } from "../ui/search-input.tsx";
import { SeverityCounts, totalOf } from "../ui/severity-counts.tsx";

const route = getRouteApi("/products");

/** Rows shown at first, and added by each "Show more". */
const PAGE_ROWS = 50;

type Product = ProductListResponse["items"][number];

/** The Products the panel and the name filter keep, in the chosen order. */
export function shownProducts(items: readonly Product[], q: string, view: DirectoryView) {
  const kept = filterEntries(
    items.map((p) => ({ ...p, detail: p.vendor })),
    q,
  ).filter(
    (p) =>
      (view.letter === undefined || letterOf(p.name) === view.letter) &&
      (!view.exploited || p.advisories.exploited > 0),
  );
  if (view.order === "advisories")
    kept.sort((a, b) => totalOf(b.advisories.bySeverity) - totalOf(a.advisories.bySeverity));
  return kept;
}

const count = (n: number | undefined) => (n === undefined ? "–" : n.toLocaleString("en"));

/** `/products`: every tracked Product, with a name filter, panel and order in the URL. */
export function ProductsPage() {
  usePageTitle(FIXED_PAGE_TITLES["/products"]);
  const { q = "", ...view } = route.useSearch();
  const navigate = route.useNavigate();
  const products = useAllProducts();
  const vendors = useAllVendors().data?.items.length;
  const categories = useCategories().data?.items.length;
  return (
    <>
      <PageHero
        eyebrow="Catalogue"
        title="Products"
        description="Every product this site tracks. Open one to see its advisories, fixes and news, or follow it."
        actions={
          <Link to="/suggest" className={buttonClass("on-dark", "large")}>
            <PlusIcon />
            Suggest a product
          </Link>
        }
        stats={[
          { label: "Products", value: count(products.data?.items.length) },
          { label: "Vendors", value: count(vendors), link: { to: "/vendors" } },
          { label: "Categories", value: count(categories), link: { to: "/categories" } },
        ]}
        art={<HeroArt glyph="box" />}
      >
        <div className="max-w-2xl">
          <SearchInput
            aria-label="Filter products by name or vendor"
            placeholder="Filter products by name or vendor"
            value={q}
            onChange={(e) =>
              navigate({ search: { ...view, q: e.target.value || undefined }, replace: true })
            }
          />
        </div>
      </PageHero>
      <QueryState query={products} what="the products" loading={<SkeletonRows />}>
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>No tracked products yet. The Admin adds them to the Catalog.</EmptyState>
          ) : (
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
              <DirectoryPanel
                view={view}
                letters={lettersIn(items.map((p) => p.name))}
                onChange={(next) => navigate({ search: { q: q || undefined, ...next } })}
              />
              <ProductTable
                // A new filter starts again at the first rows.
                key={`${q} ${view.letter} ${view.exploited} ${view.order}`}
                items={shownProducts(items, q, view)}
                total={items.length}
                q={q}
              />
            </div>
          )
        }
      </QueryState>
    </>
  );
}

const cell = "py-2.5 pr-3 align-middle";

function ProductTable({
  items,
  total,
  q,
}: {
  items: readonly Product[];
  total: number;
  q: string;
}) {
  const [rows, setRows] = useState(PAGE_ROWS);
  return (
    <section aria-label="Products" className="min-w-0 flex-1 space-y-3">
      <p role="status" className="text-dense text-text-secondary">
        {items.length === total
          ? `${total.toLocaleString("en")} products`
          : `${items.length.toLocaleString("en")} of ${total.toLocaleString("en")} products`}
      </p>
      {items.length === 0 ? (
        <NoNameMatch noun="product" q={q} />
      ) : (
        <Card className="p-0! px-4!">
          <table className="w-full border-collapse text-left">
            <caption className="sr-only">Tracked products and their advisories</caption>
            <thead className="text-dense text-text-secondary">
              <tr>
                <th scope="col" className={`${cell} font-normal`}>
                  Product
                </th>
                <th scope="col" className={`${cell} hidden font-normal md:table-cell`}>
                  Vendor
                </th>
                <th scope="col" className={`${cell} hidden font-normal xl:table-cell`}>
                  Category
                </th>
                <th scope="col" className={`${cell} font-normal`}>
                  Advisories by severity
                </th>
                <th scope="col" className={`${cell} pr-0 text-right font-normal`}>
                  <span className="sr-only">Follow</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.slice(0, rows).map((p) => (
                <tr key={p.slug} className="border-hairline border-t">
                  <th scope="row" className={`${cell} font-normal`}>
                    <Link
                      to="/products/$slug"
                      params={{ slug: p.slug }}
                      className="font-semibold text-accent hover:underline"
                    >
                      {p.name}
                    </Link>
                    {p.vendor !== null && (
                      <span className="block text-dense text-text-secondary md:hidden">
                        {p.vendor}
                      </span>
                    )}
                  </th>
                  <td className={`${cell} hidden text-text-secondary md:table-cell`}>
                    {p.vendor ?? "–"}
                  </td>
                  <td className={`${cell} hidden xl:table-cell`}>
                    {p.category === null ? (
                      "–"
                    ) : (
                      <Link
                        to="/categories/$slug"
                        params={{ slug: p.category.slug }}
                        className="text-text-secondary hover:underline"
                      >
                        {p.category.name}
                      </Link>
                    )}
                  </td>
                  <td className={cell}>
                    <SeverityCounts
                      bySeverity={p.advisories.bySeverity}
                      label={`Advisories of ${p.name} by severity`}
                    />
                  </td>
                  <td className={`${cell} pr-0 text-right`}>
                    <FollowButton slug={p.slug} name={p.name} shortcut={false} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {items.length > 0 && (
        <Pager
          shown={Math.min(rows, items.length)}
          total={items.length}
          hasMore={rows < items.length}
          loading={false}
          onMore={() => setRows(rows + PAGE_ROWS)}
        />
      )}
    </section>
  );
}
