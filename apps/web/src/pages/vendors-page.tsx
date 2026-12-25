import { FIXED_PAGE_TITLES, type VendorListResponse } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useAllProducts, useAllVendors } from "../api/api-queries.ts";
import { buttonClass } from "../ui/button.tsx";
import { cardClass } from "../ui/card.tsx";
import { DirectoryPanel, type DirectoryView, NoNameMatch } from "../ui/directory-panel.tsx";
import { filterEntries, letterOf, lettersIn } from "../ui/filter-by-name.ts";
import { HeroArt, PlusIcon } from "../ui/icons.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { EmptyState, QueryState, SkeletonCards } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { Pager } from "../ui/pager.tsx";
import { SearchInput } from "../ui/search-input.tsx";
import { SeverityCounts, totalOf } from "../ui/severity-counts.tsx";

const route = getRouteApi("/vendors");

/** Tiles shown at first, and added by each "Show more". */
const PAGE_TILES = 60;
const GRID = "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3";

type Vendor = VendorListResponse["items"][number];

const productCount = (n: number) => (n === 1 ? "1 product" : `${n} products`);
const count = (n: number | undefined) => (n === undefined ? "–" : n.toLocaleString("en"));

/** The Vendors the panel and the name filter keep, in the chosen order. */
export function shownVendors(items: readonly Vendor[], q: string, view: DirectoryView) {
  const kept = filterEntries(items, q).filter(
    (v) =>
      (view.letter === undefined || letterOf(v.name) === view.letter) &&
      (!view.exploited || v.advisories.exploited > 0),
  );
  if (view.order === "advisories")
    kept.sort((a, b) => totalOf(b.advisories.bySeverity) - totalOf(a.advisories.bySeverity));
  return kept;
}

/** `/vendors`: every Vendor of a tracked Product, with a name filter, panel and order in the URL. */
export function VendorsPage() {
  usePageTitle(FIXED_PAGE_TITLES["/vendors"]);
  const { q = "", ...view } = route.useSearch();
  const navigate = route.useNavigate();
  const vendors = useAllVendors();
  const products = useAllProducts().data?.items.length;
  return (
    <>
      <PageHero
        eyebrow="Catalogue"
        title="Vendors"
        description="The companies and projects behind the tracked products. Follow a vendor to follow all its products."
        actions={
          <Link to="/suggest" className={buttonClass("on-dark", "large")}>
            <PlusIcon />
            Suggest a product
          </Link>
        }
        stats={[
          { label: "Vendors", value: count(vendors.data?.items.length) },
          { label: "Products", value: count(products), link: { to: "/products" } },
        ]}
        art={<HeroArt glyph="building" />}
      >
        <div className="max-w-2xl">
          <SearchInput
            aria-label="Filter vendors by name"
            placeholder="Filter vendors by name"
            value={q}
            onChange={(e) =>
              navigate({ search: { ...view, q: e.target.value || undefined }, replace: true })
            }
          />
        </div>
      </PageHero>
      <QueryState
        query={vendors}
        what="the vendors"
        loading={<SkeletonCards count={9} className={GRID} />}
      >
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>No vendors yet. The Admin adds them to the Catalog.</EmptyState>
          ) : (
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
              <DirectoryPanel
                view={view}
                letters={lettersIn(items.map((v) => v.name))}
                onChange={(next) => navigate({ search: { q: q || undefined, ...next } })}
              />
              <VendorTiles
                key={`${q} ${view.letter} ${view.exploited} ${view.order}`}
                items={shownVendors(items, q, view)}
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

function VendorTiles({ items, total, q }: { items: readonly Vendor[]; total: number; q: string }) {
  const [shown, setShown] = useState(PAGE_TILES);
  return (
    <section aria-label="Vendors" className="min-w-0 flex-1 space-y-3">
      <p role="status" className="text-dense text-text-secondary">
        {items.length === total
          ? `${total.toLocaleString("en")} vendors`
          : `${items.length.toLocaleString("en")} of ${total.toLocaleString("en")} vendors`}
      </p>
      {items.length === 0 ? (
        <NoNameMatch noun="vendor" q={q} />
      ) : (
        <ul className={`grid gap-3 ${GRID}`}>
          {items.slice(0, shown).map((v) => (
            <li key={v.slug}>
              <Link
                to="/vendors/$slug"
                params={{ slug: v.slug }}
                className={`${cardClass("interactive")} h-full space-y-2 p-4!`}
              >
                <span className="block font-semibold text-accent">{v.name}</span>
                <span className="block text-dense text-text-secondary">
                  {productCount(v.productSlugs.length)}
                </span>
                <SeverityCounts
                  bySeverity={v.advisories.bySeverity}
                  label={`Advisories of ${v.name} by severity`}
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && (
        <Pager
          shown={Math.min(shown, items.length)}
          total={items.length}
          hasMore={shown < items.length}
          loading={false}
          onMore={() => setShown(shown + PAGE_TILES)}
        />
      )}
    </section>
  );
}
