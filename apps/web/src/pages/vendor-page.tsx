import { getRouteApi, Link } from "@tanstack/react-router";
import { useVendor } from "../api/api-queries.ts";
import { isNotFound } from "../api/read-api.ts";
import { advisoryListParams } from "../filters/advisory-filters.ts";
import { AdvisoryList, BulletinList } from "../ui/advisory-list.tsx";
import { Breadcrumbs } from "../ui/breadcrumbs.tsx";
import { Card } from "../ui/card.tsx";
import { Chip } from "../ui/chip.tsx";
import { ExternalLink } from "../ui/external-link.tsx";
import { FilterSidebar } from "../ui/filter-sidebar.tsx";
import { FollowButton } from "../ui/follow-button.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { EmptyState, ErrorState, SkeletonRows } from "../ui/page-states.tsx";
import { PageTabs } from "../ui/page-tabs.tsx";
import { NotFoundPage } from "./not-found-page.tsx";

const route = getRouteApi("/vendors/$slug");
/** The API takes at most 200 Products in one list request (ADR-0029). */
const MAX_PRODUCTS = 200;

/**
 * `/vendors/:slug`: a Vendor's text, links and Products, with the Advisories
 * and Bulletins of those Products (ADR-0060). Basic on purpose: the full
 * Vendor page comes later.
 */
export function VendorPage() {
  const { slug } = route.useParams();
  const { tab = "advisories", ...filters } = route.useSearch();
  const navigate = route.useNavigate();
  const vendor = useVendor(slug);

  if (vendor.isPending) return <SkeletonRows count={4} />;
  if (isNotFound(vendor.error)) return <NotFoundPage what="Vendor" />;
  if (vendor.isError)
    return <ErrorState what="this Vendor" error={vendor.error} onRetry={() => vendor.refetch()} />;

  const v = vendor.data;
  // shortcut: lists only the first 200 Products' Advisories; a vendor= API filter lifts it.
  const productSlugs = v.products.slice(0, MAX_PRODUCTS).map((p) => p.slug);
  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "Latest", link: { to: "/" } }, { label: v.name }]} />
      <PageHeader
        title={v.name}
        eyebrow={<span className="text-text-secondary text-xs">Vendor</span>}
        actions={<FollowButton kind="vendors" slug={v.slug} name={v.name} />}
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
              { id: "bulletins", label: "Bulletins" },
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
                    { products: productSlugs },
                  )}
                  empty={`No Advisories for ${v.name}'s Products match these filters.`}
                />
              </div>
            </div>
          )}
          {tab === "bulletins" && (
            <BulletinList
              params={new URLSearchParams({ product: productSlugs.join(",") })}
              empty={`No Bulletins from ${v.name}'s Products yet.`}
            />
          )}
        </>
      )}
    </div>
  );
}
