import type { VendorPageResponse } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useVendor } from "../api/api-queries.ts";
import { advisoryListParams } from "../filters/advisory-filters.ts";
import { BulletinList } from "../ui/advisory-list.tsx";
import { Breadcrumbs } from "../ui/breadcrumbs.tsx";
import { Card } from "../ui/card.tsx";
import { Chip } from "../ui/chip.tsx";
import { ExternalLink } from "../ui/external-link.tsx";
import { FeedLink } from "../ui/feed-link.tsx";
import { FilteredAdvisoryList } from "../ui/filtered-advisory-list.tsx";
import { FixFirstList } from "../ui/fix-first-list.tsx";
import { FollowButton } from "../ui/follow-button.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { EmptyState, QueryState, SkeletonPage } from "../ui/page-states.tsx";
import { PageTabs } from "../ui/page-tabs.tsx";
import { usePageTitle } from "../ui/page-title.ts";
import { SourceStatus } from "../ui/source-status.tsx";
import { NotFoundPage } from "./not-found-page.tsx";

const route = getRouteApi("/vendors/$slug");

/**
 * `/vendors/:slug`: a Vendor's text, links and Products, then tabs for those
 * Products' Advisories, Fix this first (ADR-0047), Bulletins and Coverage
 * (ADR-0034, ADR-0060).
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

function VendorDetails({ vendor: v }: { vendor: VendorPageResponse }) {
  const { tab = "advisories", ...filters } = route.useSearch();
  const navigate = route.useNavigate();
  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "Latest", link: { to: "/" } }, { label: v.name }]} />
      <PageHeader
        title={v.name}
        eyebrow={<span className="text-text-secondary text-xs">Vendor</span>}
        actions={
          <>
            <FeedLink href={`/feeds/vendors/${v.slug}.atom`} what={`${v.name} advisories`} />
            <FollowButton kind="vendors" slug={v.slug} name={v.name} />
          </>
        }
      >
        {v.description && <p className="text-text-secondary">{v.description}</p>}
        {(v.website || v.securityUrl) && (
          <p className="flex flex-wrap gap-4">
            {v.website && <ExternalLink href={v.website}>Website</ExternalLink>}
            {v.securityUrl && <ExternalLink href={v.securityUrl}>Security page</ExternalLink>}
          </p>
        )}
      </PageHeader>
      <Card variant="compact" as="section" aria-label="Products">
        {v.products.length === 0 ? (
          <p className="text-text-secondary">No Products of {v.name} are in the Catalog yet.</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {v.products.map((p) => (
              <li key={p.slug}>
                <Chip>
                  <Link to="/products/$slug" params={{ slug: p.slug }}>
                    {p.name}
                  </Link>
                </Chip>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {v.products.length === 0 ? (
        <EmptyState>No Advisories or Bulletins until {v.name} has Products.</EmptyState>
      ) : (
        <>
          <PageTabs
            tabs={[
              { id: "advisories", label: "Advisories" },
              { id: "fix-first", label: "Fix this first" },
              { id: "bulletins", label: "Bulletins" },
              { id: "coverage", label: "Coverage" },
            ]}
            current={tab}
          />
          {tab === "advisories" && (
            <FilteredAdvisoryList
              filters={filters}
              onChange={(next) => navigate({ search: { ...next, tab } })}
              params={advisoryListParams({ ...filters, product: undefined }, { vendors: [v.slug] })}
              empty={`No Advisories for ${v.name}'s Products match these filters.`}
            />
          )}
          {tab === "fix-first" && (
            <FixFirstList
              params={new URLSearchParams({ vendor: v.slug })}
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
        </>
      )}
    </div>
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
        // Wide table pattern (ADR-0058): scrolls sideways, first column stays.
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
                      <div className="max-w-48 break-all font-mono text-text-secondary text-xs">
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
