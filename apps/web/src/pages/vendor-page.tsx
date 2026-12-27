import type { VendorPageResponse } from "@sti/core";
import { getRouteApi } from "@tanstack/react-router";
import { useAdvisoriesOfProducts, useVendor, useVendorList } from "../api/api-queries.ts";
import { type AdvisoryFilters, advisoryListParams } from "../filters/advisory-filters.ts";
import { BulletinList } from "../ui/advisory-list.tsx";
import { countText } from "../ui/count-text.ts";
import { DataTable } from "../ui/data-table.tsx";
import { EntryTile, EntryTiles } from "../ui/entry-tiles.tsx";
import { FilteredAdvisoryList, FilteredFixFirstList } from "../ui/filtered-advisory-list.tsx";
import { FollowButton } from "../ui/follow-button.tsx";
import {
  advisoryCountStats,
  HeroExploitedLink,
  HeroExternalLink,
  HeroFeedLink,
} from "../ui/hero-actions.tsx";
import { HeroArt } from "../ui/icons.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { EmptyState, QueryState, SkeletonPage, StatusNote } from "../ui/page-states.tsx";
import { PageTabs } from "../ui/page-tabs.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { SeverityCounts, totalOf } from "../ui/severity-counts.tsx";
import { ShowMoreList } from "../ui/show-more.tsx";
import { SourceStatus } from "../ui/source-status.tsx";
import { NotFoundPage } from "./not-found-page.tsx";

const route = getRouteApi("/vendors/$slug");

/**
 * `/vendors/:slug`: the hero with its links and counts, its Products as tiles, then
 * tabs for those Products' Advisories, Fix this first, Bulletins and Coverage.
 */
export function VendorPage() {
  const { slug } = route.useParams();
  const vendor = useVendor(slug);
  usePageTitle(vendor.data?.name);

  return (
    <QueryState
      query={vendor}
      what="this Vendor"
      loading={<SkeletonPage />}
      notFound={<NotFoundPage what="Vendor" />}
    >
      {(v) => <VendorDetails vendor={v} />}
    </QueryState>
  );
}

function VendorHero({ vendor: v }: { vendor: VendorPageResponse }) {
  // The Vendors list counts each Advisory once over its Products; it has this one too.
  const counts = useVendorList([v.slug]).data?.items[0]?.advisories;
  const here = { to: "/vendors/$slug", params: { slug: v.slug } } as const;
  return (
    <PageHero
      crumbs={[{ label: "Vendors", link: { to: "/vendors" } }, { label: v.name }]}
      eyebrow="Vendor"
      title={v.name}
      description={v.description ?? undefined}
      actions={
        <>
          <FollowButton kind="vendors" slug={v.slug} name={v.name} />
          <HeroExploitedLink here={here} count={counts?.exploited} />
          <HeroExternalLink href={v.securityUrl}>Security page</HeroExternalLink>
          <HeroExternalLink href={v.website}>Website</HeroExternalLink>
          <HeroFeedLink href={`/feeds/vendors/${v.slug}.atom`} what={`${v.name} advisories`} />
        </>
      }
      stats={[
        { label: "Products", value: countText(v.products.length) },
        ...advisoryCountStats(here, {
          advisories: counts && totalOf(counts.bySeverity),
          exploited: counts?.exploited,
          critical: counts?.bySeverity.critical,
        }),
      ]}
      art={<HeroArt glyph="building" />}
    />
  );
}

/** The Vendor's Products as tiles, each with its Advisories by severity. */
function ProductTiles({ vendor: v }: { vendor: VendorPageResponse }) {
  const counts = useAdvisoriesOfProducts(v.products);
  return (
    <PageSection title={`Products (${countText(v.products.length)})`}>
      <ShowMoreList items={v.products} shown={8} noun="products">
        {(shown) => (
          <EntryTiles>
            {shown.map((p) => {
              const advisories = counts.get(p.slug);
              return (
                <EntryTile
                  key={p.slug}
                  link={{ to: "/products/$slug", params: { slug: p.slug } }}
                  name={p.name}
                >
                  {advisories && <SeverityCounts bySeverity={advisories.bySeverity} of={p.name} />}
                </EntryTile>
              );
            })}
          </EntryTiles>
        )}
      </ShowMoreList>
    </PageSection>
  );
}

function VendorDetails({ vendor: v }: { vendor: VendorPageResponse }) {
  const { tab = "advisories", ...filters } = route.useSearch();
  const navigate = route.useNavigate();
  const setFilters = (next: AdvisoryFilters) => navigate({ search: { ...next, tab } });
  return (
    <>
      <VendorHero vendor={v} />
      <div className="space-y-6">
        {v.products.length === 0 ? (
          <EmptyState>
            No Products of {v.name} are in the Catalog yet, so it has no Advisories or Bulletins.
          </EmptyState>
        ) : (
          <>
            <ProductTiles vendor={v} />
            <PageTabs
              tabs={[
                { id: "advisories", label: "Advisories" },
                { id: "fix-first", label: "Fix this first" },
                { id: "bulletins", label: "Bulletins" },
                { id: "coverage", label: "Coverage" },
              ]}
              current={tab}
            >
              {tab === "advisories" && (
                <FilteredAdvisoryList
                  filters={filters}
                  onChange={setFilters}
                  params={advisoryListParams(
                    { ...filters, product: undefined },
                    { vendors: [v.slug] },
                  )}
                  empty={`No Advisories for ${v.name}'s Products match these filters.`}
                />
              )}
              {tab === "fix-first" && (
                <FilteredFixFirstList
                  filters={filters}
                  onChange={setFilters}
                  scope={new URLSearchParams({ vendor: v.slug })}
                  empty={`No Advisories for ${v.name}'s Products yet.`}
                />
              )}
              {tab === "bulletins" && (
                <BulletinList
                  params={new URLSearchParams({ vendor: v.slug })}
                  empty={`No Bulletins from ${v.name}'s Products yet.`}
                />
              )}
              {tab === "coverage" && <CoverageTab vendor={v} />}
            </PageTabs>
          </>
        )}
      </div>
    </>
  );
}

function CoverageTab({ vendor: v }: { vendor: VendorPageResponse }) {
  const { uncoveredProducts, sources } = v.coverage;
  const uncovered = v.products.filter((p) => uncoveredProducts.includes(p.slug));
  return (
    <div className="space-y-4">
      {uncovered.length === 0 ? (
        <p>Every Product of {v.name} is covered.</p>
      ) : (
        <StatusNote>
          {uncovered.length} of {v.products.length} Products {uncovered.length === 1 ? "is" : "are"}{" "}
          not covered: {uncovered.map((p) => p.name).join(", ")}.
        </StatusNote>
      )}
      {sources.length > 0 && (
        <DataTable
          caption={`Sources that cover ${v.name}'s Products`}
          wide="min-w-md"
          columns={[
            {
              label: "Source",
              rowHeader: true,
              cell: (s) => (
                <>
                  {s.name}
                  {s.feedUrl !== null && (
                    <div className="max-w-48 break-all font-mono text-text-secondary">
                      {s.feedUrl}
                    </div>
                  )}
                </>
              ),
            },
            { label: "Products", cell: (s) => `${s.productCount} of ${v.products.length}` },
            { label: "Status", cell: (s) => <SourceStatus status={s.status} /> },
          ]}
          rows={sources}
          rowKey={(s) => s.sourceId}
        />
      )}
    </div>
  );
}
