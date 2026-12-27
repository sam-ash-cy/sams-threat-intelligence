import { FIXED_PAGE_TITLES } from "@sti/core";
import { getRouteApi } from "@tanstack/react-router";
import { useAllVendors } from "../api/api-queries.ts";
import { CatalogueList } from "../ui/catalogue-list.tsx";
import { countOf, countText } from "../ui/count-text.ts";
import { EntryTile, EntryTiles } from "../ui/entry-tiles.tsx";
import { SuggestProductLink } from "../ui/hero-actions.tsx";
import { HeroArt } from "../ui/icons.tsx";
import { ListSearchBox } from "../ui/list-search-box.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { EmptyState, QueryState, SkeletonCards } from "../ui/page-states.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { SeverityCounts } from "../ui/severity-counts.tsx";

const route = getRouteApi("/vendors");

/** Tiles on one page. */
const PAGE_TILES = 24;
const COLUMNS = "sm:grid-cols-2 xl:grid-cols-3";

/** `/vendors`: every Vendor of a tracked Product, with a name filter, panel and order in the URL. */
export function VendorsPage() {
  usePageTitle(FIXED_PAGE_TITLES["/vendors"]);
  const { q = "", ...view } = route.useSearch();
  const navigate = route.useNavigate();
  const vendors = useAllVendors();
  return (
    <>
      <PageHero
        eyebrow="Catalogue"
        title="Vendors"
        description="The companies and projects behind the tracked products. Follow a vendor to follow all its products."
        actions={<SuggestProductLink />}
        stats={[
          { label: "Vendors", value: countText(vendors.data?.items.length) },
          {
            label: "Products",
            value: countText(vendors.data?.productCount),
            link: { to: "/products" },
          },
        ]}
        art={<HeroArt glyph="building" />}
      >
        <ListSearchBox label="Filter vendors by name" />
      </PageHero>
      <QueryState
        query={vendors}
        what="the vendors"
        loading={<SkeletonCards count={9} className={COLUMNS} />}
      >
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState>No vendors yet.</EmptyState>
          ) : (
            <CatalogueList
              noun="vendor"
              label="Vendors"
              items={items}
              q={q}
              view={view}
              onChange={(next) => navigate({ search: { q: q || undefined, ...next } })}
              size={PAGE_TILES}
            >
              {(vendors) => (
                <EntryTiles columns={COLUMNS}>
                  {vendors.map((v) => (
                    <EntryTile
                      key={v.slug}
                      link={{ to: "/vendors/$slug", params: { slug: v.slug } }}
                      name={v.name}
                      detail={countOf(v.productSlugs.length, "product")}
                    >
                      <SeverityCounts bySeverity={v.advisories.bySeverity} of={v.name} />
                    </EntryTile>
                  ))}
                </EntryTiles>
              )}
            </CatalogueList>
          )
        }
      </QueryState>
    </>
  );
}
