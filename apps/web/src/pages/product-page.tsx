import type { ProductPageResponse } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useFixFirst, useProduct } from "../api/api-queries.ts";
import { advisoryListParams } from "../filters/advisory-filters.ts";
import { BulletinList } from "../ui/advisory-list.tsx";
import { Breadcrumbs } from "../ui/breadcrumbs.tsx";
import { ExternalLink } from "../ui/external-link.tsx";
import { FeedLink } from "../ui/feed-link.tsx";
import { FilteredAdvisoryList } from "../ui/filtered-advisory-list.tsx";
import { FixFirstList } from "../ui/fix-first-list.tsx";
import { FollowButton } from "../ui/follow-button.tsx";
import { LifecycleSummary, RecentReleases } from "../ui/lifecycle-summary.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { QueryState, SkeletonPage } from "../ui/page-states.tsx";
import { PageTabs } from "../ui/page-tabs.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { ProductFixesList } from "../ui/product-fixes-list.tsx";
import { ProductStats } from "../ui/product-stats.tsx";
import { RelativeTime } from "../ui/relative-time.tsx";
import { SourceStatus } from "../ui/source-status.tsx";
import { NotFoundPage } from "./not-found-page.tsx";

const route = getRouteApi("/products/$slug");

/** Fix this first sits above the tabs, so it shows the top of each list and links to the rest. */
const FIX_FIRST_SHOWN = 5;

function FixFirstSection({ product: p }: { product: ProductPageResponse }) {
  const params = new URLSearchParams({ product: p.slug, limit: String(FIX_FIRST_SHOWN) });
  // The same query FixFirstList runs, so it is read once; a full list may have more.
  const { data } = useFixFirst(params);
  const full =
    data !== undefined &&
    (data.items.length >= FIX_FIRST_SHOWN || data.possible.length >= FIX_FIRST_SHOWN);
  return (
    <PageSection title="Fix this first">
      <FixFirstList params={params} empty={`No advisories for ${p.name} yet.`} />
      {full && (
        <Link
          to="/fix-first"
          search={{ product: p.slug }}
          className="inline-flex min-h-target items-center text-accent hover:underline"
        >
          See the full Fix this first list for {p.name}
        </Link>
      )}
    </PageSection>
  );
}

/**
 * `/products/:slug` in ADR-0059's order: identity, latest version and
 * support (ADR-0045) and Fix this first (ADR-0047) always shown, then tabs
 * for Advisories with their counts, Fixes, Releases and Bulletins, and
 * Coverage (ADR-0034).
 */
export function ProductPage() {
  const { slug } = route.useParams();
  const product = useProduct(slug);
  const p = product.data;
  usePageTitle(p && (p.vendor === null ? p.name : `${p.name} by ${p.vendor.name}`));

  return (
    <QueryState
      query={product}
      what="this Product"
      loading={<SkeletonPage />}
      notFound={<NotFoundPage what="Product" />}
    >
      {(p) => <ProductDetails product={p} />}
    </QueryState>
  );
}

function ProductDetails({ product: p }: { product: ProductPageResponse }) {
  const { tab = "advisories", ...filters } = route.useSearch();
  const navigate = route.useNavigate();
  const firstCategory = p.categories[0];
  return (
    <div className="space-y-4">
      <Breadcrumbs
        items={[
          { label: "Categories", link: { to: "/categories" } },
          firstCategory && {
            label: firstCategory.name,
            link: { to: "/categories/$slug", params: { slug: firstCategory.slug } },
          },
          { label: p.name },
        ]}
      />
      <PageHeader
        title={p.name}
        actions={
          <>
            <FeedLink href={`/feeds/products/${p.slug}.atom`} what={`${p.name} advisories`} />
            <FollowButton slug={p.slug} name={p.name} />
          </>
        }
      >
        {p.vendor && (
          <p>
            By{" "}
            <Link
              to="/vendors/$slug"
              params={{ slug: p.vendor.slug }}
              className="text-accent hover:underline"
            >
              {p.vendor.name}
            </Link>
          </p>
        )}
        {p.description && <p className="text-text-secondary">{p.description}</p>}
        {p.website && (
          <p className="flex min-h-target items-center">
            <ExternalLink href={p.website}>Website</ExternalLink>
          </p>
        )}
        <p className="flex flex-wrap gap-2 text-text-secondary">
          {p.categories.map((c) => (
            <Link
              key={c.slug}
              to="/categories/$slug"
              params={{ slug: c.slug }}
              className="inline-flex min-h-target items-center hover:underline"
            >
              {c.name}
            </Link>
          ))}
        </p>
        {p.identifiers.length > 0 && (
          <details className="text-dense">
            <summary className="min-h-target cursor-pointer text-text-secondary">
              How we match this product
            </summary>
            <p className="mb-1 text-text-secondary">
              An advisory is linked to {p.name} when a Source names one of these identifiers:
            </p>
            <ul aria-label="Identifiers" className="space-y-1 font-mono">
              {p.identifiers.map((i) => (
                <li key={i.label} className="break-all">
                  {i.label}
                </li>
              ))}
            </ul>
          </details>
        )}
      </PageHeader>
      <LifecycleSummary product={p} />
      <FixFirstSection product={p} />
      <PageTabs
        tabs={[
          { id: "advisories", label: "Advisories" },
          { id: "fixes", label: "Fixes" },
          { id: "bulletins", label: "Releases and news" },
          { id: "coverage", label: "Data sources" },
        ]}
        current={tab}
      />
      {tab === "advisories" && (
        <div className="space-y-4">
          <ProductStats stats={p.stats} />
          <FilteredAdvisoryList
            filters={filters}
            onChange={(next) => navigate({ search: { ...next, tab } })}
            params={advisoryListParams({ ...filters, product: undefined }, { products: [p.slug] })}
            empty={`No advisories for ${p.name} match these filters.`}
          />
        </div>
      )}
      {tab === "fixes" && <ProductFixesList slug={p.slug} name={p.name} />}
      {tab === "bulletins" && (
        <div className="space-y-4">
          {p.releases.length > 0 && (
            <PageSection title="Recent releases">
              <RecentReleases product={p} />
            </PageSection>
          )}
          <PageSection title="News">
            <BulletinList
              params={new URLSearchParams({ product: p.slug })}
              empty={
                p.feeds.length > 0
                  ? `No news from ${p.name}'s feeds yet.`
                  : `${p.name} has no news feeds in our catalog.`
              }
            />
          </PageSection>
        </div>
      )}
      {tab === "coverage" && <CoverageTab product={p} />}
    </div>
  );
}

function CoverageTab({ product }: { product: ProductPageResponse }) {
  const { coverage, feeds, name } = product;
  // endoflife.date gives support dates, never Advisories, so it covers nothing by itself.
  const reporting = coverage.filter((s) => s.sourceId !== "endoflife-date");
  const why =
    reporting.length === 0
      ? "no data source can match its identifiers."
      : reporting.every((s) => s.status !== "working")
        ? "none of its data sources is working."
        : null;
  return (
    <div className="space-y-4">
      {why !== null && (
        <p role="status" className="rounded-control border border-border p-3">
          {name} is not covered: {why}
        </p>
      )}
      {coverage.length > 0 && (
        // Wide table pattern (ADR-0058): scrolls sideways, first column stays.
        <section
          aria-label="Coverage table"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must be reachable by keyboard
          tabIndex={0}
          className="overflow-x-auto"
        >
          <table className="w-full min-w-xl border-collapse text-left text-dense">
            <caption className="sr-only">Data sources that cover {name}, and their health</caption>
            <thead className="text-text-secondary">
              <tr>
                <th scope="col" className="sticky left-0 bg-page py-1 pr-3 font-normal">
                  Source
                </th>
                <th scope="col" className="py-1 font-normal">
                  Matches on
                </th>
                <th scope="col" className="py-1 font-normal">
                  Status
                </th>
                <th scope="col" className="py-1 font-normal">
                  Last synced
                </th>
              </tr>
            </thead>
            <tbody>
              {coverage.map((s) => (
                <tr key={s.sourceId} className="border-hairline border-t align-top">
                  <th scope="row" className="sticky left-0 bg-page py-2 pr-3 font-normal">
                    {s.name}
                  </th>
                  <td className="py-2 font-mono text-dense">
                    {s.matchesOn.map((m) => (
                      <div key={m}>{m}</div>
                    ))}
                  </td>
                  <td className="py-2">
                    {/* The error text is for the Admin page; visitors see only the status. */}
                    <SourceStatus status={s.status} />
                  </td>
                  <td className="py-2">
                    <RelativeTime iso={s.lastSuccessAt?.toISOString() ?? null} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {feeds.length > 0 && (
        <PageSection title="Feeds">
          <ul>
            {feeds.map((f) => (
              <li key={f}>
                <ExternalLink href={f} />
              </li>
            ))}
          </ul>
        </PageSection>
      )}
    </div>
  );
}
