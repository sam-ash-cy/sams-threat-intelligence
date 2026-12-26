import type { VendorPageResponse } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import {
  MAX_PRODUCTS_PER_REQUEST,
  useProductList,
  useVendor,
  useVendorList,
} from "../api/api-queries.ts";
import { advisoryListParams } from "../filters/advisory-filters.ts";
import { BulletinList } from "../ui/advisory-list.tsx";
import { buttonClass } from "../ui/button.tsx";
import { cardClass } from "../ui/card.tsx";
import { isWebUrl } from "../ui/external-link.tsx";
import { HeroFeedLink } from "../ui/feed-link.tsx";
import { FilteredAdvisoryList, FilteredFixFirstList } from "../ui/filtered-advisory-list.tsx";
import { FollowButton } from "../ui/follow-button.tsx";
import { ExternalIcon, FlameIcon, HeroArt } from "../ui/icons.tsx";
import { PageHero } from "../ui/page-hero.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { EmptyState, QueryState, SkeletonPage } from "../ui/page-states.tsx";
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
  const total = counts && totalOf(counts.bySeverity);
  const shown = (n: number | undefined) => (n === undefined ? "–" : n.toLocaleString("en"));
  const advisories = { to: "/vendors/$slug", params: { slug: v.slug } } as const;
  return (
    <PageHero
      crumbs={[{ label: "Vendors", link: { to: "/vendors" } }, { label: v.name }]}
      eyebrow="Vendor"
      title={v.name}
      description={v.description ?? undefined}
      actions={
        <>
          <FollowButton kind="vendors" slug={v.slug} name={v.name} />
          {counts !== undefined && counts.exploited > 0 && (
            <Link
              {...advisories}
              search={{ tab: "advisories", exploited: true }}
              className={buttonClass("red", "large")}
            >
              <FlameIcon />
              {counts.exploited.toLocaleString("en")} exploited
            </Link>
          )}
          {v.securityUrl && isWebUrl(v.securityUrl) && (
            <HeroExternalLink href={v.securityUrl}>Security page</HeroExternalLink>
          )}
          {v.website && isWebUrl(v.website) && (
            <HeroExternalLink href={v.website}>Website</HeroExternalLink>
          )}
          <HeroFeedLink href={`/feeds/vendors/${v.slug}.atom`} what={`${v.name} advisories`} />
        </>
      }
      stats={[
        { label: "Products", value: v.products.length.toLocaleString("en") },
        {
          label: "Advisories",
          value: shown(total),
          link: { ...advisories, search: { tab: "advisories" } },
        },
        {
          label: "Exploited",
          value: shown(counts?.exploited),
          detail: "in CISA KEV",
          tone: "red",
          link: { ...advisories, search: { tab: "advisories", exploited: true } },
        },
        {
          label: "Critical",
          value: shown(counts?.bySeverity.critical),
          tone: "red",
          link: { ...advisories, search: { tab: "advisories", severity: "critical" } },
        },
      ]}
      art={<HeroArt glyph="building" />}
    />
  );
}

/** A link out of the site as a key action in the navy hero. */
function HeroExternalLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={buttonClass("on-dark", "large")}
    >
      {children}
      <ExternalIcon />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

/** The Vendor's Products as tiles, each with its Advisories by severity. */
function ProductTiles({ vendor: v }: { vendor: VendorPageResponse }) {
  const slugs = v.products.slice(0, MAX_PRODUCTS_PER_REQUEST).map((p) => p.slug);
  const counts = new Map(
    (useProductList(slugs).data?.items ?? []).map((p) => [p.slug, p.advisories] as const),
  );
  return (
    <PageSection title={`Products (${v.products.length.toLocaleString("en")})`}>
      <ShowMoreList items={v.products} shown={8} noun="products">
        {(shown) => (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {shown.map((p) => {
              const advisories = counts.get(p.slug);
              return (
                <li key={p.slug}>
                  <Link
                    to="/products/$slug"
                    params={{ slug: p.slug }}
                    className={`${cardClass("interactive")} h-full space-y-2 p-4!`}
                  >
                    <span className="block font-semibold text-accent">{p.name}</span>
                    {advisories !== undefined && (
                      <SeverityCounts
                        bySeverity={advisories.bySeverity}
                        label={`Advisories of ${p.name} by severity`}
                      />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </ShowMoreList>
    </PageSection>
  );
}

function VendorDetails({ vendor: v }: { vendor: VendorPageResponse }) {
  const { tab = "advisories", ...filters } = route.useSearch();
  const navigate = route.useNavigate();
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
                  onChange={(next) => navigate({ search: { ...next, tab } })}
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
                  onChange={(next) => navigate({ search: { ...next, tab } })}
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
        <p role="status" className="rounded-control border border-border p-3">
          {uncovered.length} of {v.products.length} Products {uncovered.length === 1 ? "is" : "are"}{" "}
          not covered: {uncovered.map((p) => p.name).join(", ")}.
        </p>
      )}
      {sources.length > 0 && (
        // Wide table pattern: scrolls sideways, first column stays.
        <section
          aria-label="Coverage table"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must be reachable by keyboard
          tabIndex={0}
          className="overflow-x-auto"
        >
          <table className="w-full min-w-md border-collapse text-left text-dense">
            <caption className="sr-only">Sources that cover {v.name}'s Products</caption>
            <thead className="text-text-secondary">
              <tr>
                <th scope="col" className="sticky left-0 bg-page py-1 pr-3 font-normal">
                  Source
                </th>
                <th scope="col" className="py-1 pr-3 font-normal">
                  Products
                </th>
                <th scope="col" className="py-1 font-normal">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => (
                <tr key={s.sourceId} className="border-hairline border-t align-top">
                  <th scope="row" className="sticky left-0 bg-page py-2 pr-3 font-normal">
                    {s.name}
                    {s.feedUrl !== null && (
                      <div className="max-w-48 break-all font-mono text-text-secondary text-dense">
                        {s.feedUrl}
                      </div>
                    )}
                  </th>
                  <td className="py-2 pr-3">
                    {s.productCount} of {v.products.length}
                  </td>
                  <td className="py-2">
                    <SourceStatus status={s.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
