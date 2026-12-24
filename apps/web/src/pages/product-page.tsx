import { FIX_FIRST_MAX_LIMIT, type ProductPageResponse } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useFixFirst, useProduct } from "../api/api-queries.ts";
import { advisoryListParams } from "../filters/advisory-filters.ts";
import { BulletinList } from "../ui/advisory-list.tsx";
import { Breadcrumbs } from "../ui/breadcrumbs.tsx";
import { Button } from "../ui/button.tsx";
import { Chip } from "../ui/chip.tsx";
import { ExternalLink } from "../ui/external-link.tsx";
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

/** Fix this first sits above the tabs, so it shows the top of each list until asked for more. */
const FIX_FIRST_SHOWN = 10;

function FixFirstSection({ product: p }: { product: ProductPageResponse }) {
  const [limit, setLimit] = useState(FIX_FIRST_SHOWN);
  const params = new URLSearchParams({ product: p.slug, limit: String(limit) });
  // The same query FixFirstList runs, so it is read once; a full list may have more.
  const { data } = useFixFirst(params);
  const full = data !== undefined && (data.items.length >= limit || data.possible.length >= limit);
  return (
    <PageSection title="Fix this first">
      <FixFirstList params={params} empty={`No Advisories for ${p.name} yet.`} />
      {full &&
        (limit < FIX_FIRST_MAX_LIMIT ? (
          <Button className="w-full bg-surface" onClick={() => setLimit(FIX_FIRST_MAX_LIMIT)}>
            Show up to {FIX_FIRST_MAX_LIMIT}
          </Button>
        ) : (
          <p className="text-text-secondary">
            The top {FIX_FIRST_MAX_LIMIT} of each list. The Advisories tab lists every one.
          </p>
        ))}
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
      <PageHeader title={p.name} actions={<FollowButton slug={p.slug} name={p.name} />}>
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
        <ul aria-label="Identifiers" className="flex flex-wrap gap-2">
          {p.identifiers.map((i) => (
            <li key={i.label}>
              <Chip mono>{i.label}</Chip>
            </li>
          ))}
        </ul>
      </PageHeader>
      <LifecycleSummary product={p} />
      <FixFirstSection product={p} />
      <PageTabs
        tabs={[
          { id: "advisories", label: "Advisories" },
          { id: "fixes", label: "Fixes" },
          { id: "bulletins", label: "Releases and Bulletins" },
          { id: "coverage", label: "Coverage" },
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
            empty={`No Advisories for ${p.name} match these filters.`}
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
          <PageSection title="Bulletins">
            <BulletinList
              params={new URLSearchParams({ product: p.slug })}
              empty={
                p.feeds.length > 0
                  ? `No Bulletins from ${p.name}'s feeds yet.`
                  : `${p.name} has no feeds in the Catalog.`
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
      ? "no Source can match its Identifiers."
      : reporting.every((s) => s.status !== "working")
        ? "none of its Sources is working."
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
            <caption className="sr-only">Sources that cover {name}, and their health</caption>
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
                  <td className="py-2 font-mono text-xs">
                    {s.matchesOn.map((m) => (
                      <div key={m}>{m}</div>
                    ))}
                  </td>
                  <td className="py-2">
                    <SourceStatus status={s.status} />
                    {s.status === "failing" && s.lastError !== null && (
                      <div className="text-text-secondary">{s.lastError}</div>
                    )}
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
