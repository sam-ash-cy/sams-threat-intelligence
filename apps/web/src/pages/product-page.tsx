import type { ProductPageResponse } from "@sti/core";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useProduct } from "../api/api-queries.ts";
import { isNotFound } from "../api/read-api.ts";
import { advisoryListParams } from "../filters/advisory-filters.ts";
import { AdvisoryList, BulletinList } from "../ui/advisory-list.tsx";
import { Breadcrumbs } from "../ui/breadcrumbs.tsx";
import { Chip } from "../ui/chip.tsx";
import { ExternalLink } from "../ui/external-link.tsx";
import { FilterSidebar } from "../ui/filter-sidebar.tsx";
import { FollowButton } from "../ui/follow-button.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { ErrorState, SkeletonRows } from "../ui/page-states.tsx";
import { PageTabs } from "../ui/page-tabs.tsx";
import { RelativeTime } from "../ui/relative-time.tsx";
import { SourceStatus } from "../ui/source-status.tsx";
import { NotFoundPage } from "./not-found-page.tsx";

const route = getRouteApi("/products/$slug");

/** `/products/:slug`: one Product with Advisories, Bulletins and Coverage tabs (ADR-0016). */
export function ProductPage() {
  const { slug } = route.useParams();
  const { tab = "advisories", ...filters } = route.useSearch();
  const navigate = route.useNavigate();
  const product = useProduct(slug);

  if (product.isPending) return <SkeletonRows count={4} />;
  if (isNotFound(product.error)) return <NotFoundPage what="Product" />;
  if (product.isError)
    return (
      <ErrorState what="this Product" error={product.error} onRetry={() => product.refetch()} />
    );

  const p = product.data;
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
        {p.website && <ExternalLink href={p.website}>Website</ExternalLink>}
        <p className="flex flex-wrap gap-2 text-text-secondary">
          {p.categories.map((c) => (
            <Link
              key={c.slug}
              to="/categories/$slug"
              params={{ slug: c.slug }}
              className="hover:underline"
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
      <PageTabs
        tabs={[
          { id: "advisories", label: "Advisories" },
          { id: "bulletins", label: "Bulletins" },
          { id: "coverage", label: "Coverage" },
        ]}
        current={tab}
      />
      {tab === "advisories" && (
        <div className="flex flex-col gap-6 md:flex-row">
          <FilterSidebar
            filters={filters}
            onChange={(next) => navigate({ search: { ...next, tab } })}
          />
          <div className="min-w-0 flex-1">
            <AdvisoryList
              params={advisoryListParams(
                { ...filters, product: undefined },
                { products: [p.slug] },
              )}
              empty={`No Advisories for ${p.name} match these filters.`}
            />
          </div>
        </div>
      )}
      {tab === "bulletins" && (
        <BulletinList
          params={new URLSearchParams({ product: p.slug })}
          empty={
            p.feeds.length > 0
              ? `No Bulletins from ${p.name}'s feeds yet.`
              : `${p.name} has no feeds in the Catalog.`
          }
        />
      )}
      {tab === "coverage" && <CoverageTab product={p} />}
    </div>
  );
}

function CoverageTab({ product }: { product: ProductPageResponse }) {
  const { coverage, feeds, name } = product;
  const why =
    coverage.length === 0
      ? "no Source can match its Identifiers."
      : coverage.every((s) => s.status !== "working")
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
        <table className="w-full border-collapse text-left text-dense">
          <caption className="sr-only">Sources that cover {name}, and their health</caption>
          <thead className="text-text-secondary">
            <tr>
              <th scope="col" className="py-1 font-normal">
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
                <td className="py-2">{s.name}</td>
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
