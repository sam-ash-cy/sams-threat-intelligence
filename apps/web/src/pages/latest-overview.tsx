import { Link } from "@tanstack/react-router";
import {
  MAX_PRODUCTS_PER_REQUEST,
  scopeParams,
  useBulletinList,
  useCategories,
} from "../api/api-queries.ts";
import { topLevelCategories } from "../api/top-level-categories.ts";
import { useFollowed } from "../following/following-store.ts";
import { BulletinRow } from "../ui/bulletin-row.tsx";
import { CategoryLinks } from "../ui/category-links.tsx";
import { FixFirstList } from "../ui/fix-first-list.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { SiteSearchForm } from "../ui/site-search-form.tsx";

/** How many Advisories of each Fix this first list the overview shows. */
const FIX_FIRST_SHOWN = "5";

/** The Breaking strip shows this many items at most. */
const BREAKING_SHOWN = "5";
const BREAKING_PARAMS = new URLSearchParams({ breaking: "true", limit: BREAKING_SHOWN });

/**
 * Official and vendor items of the last 24 hours (ADR-0042). Shown only when
 * there are some: a quiet day, a slow request or a failed one leaves no strip.
 */
function BreakingStrip() {
  const items = useBulletinList(BREAKING_PARAMS).data?.pages[0]?.items ?? [];
  if (items.length === 0) return null;
  return (
    <PageSection title="Breaking">
      <div className="overflow-hidden rounded-control border border-hairline">
        {items.map((bulletin) => (
          <BulletinRow
            key={`${bulletin.source.id} ${bulletin.url} ${bulletin.title}`}
            bulletin={bulletin}
          />
        ))}
      </div>
    </PageSection>
  );
}

/**
 * Latest's ways in and what to fix first (ADR-0059): search, the featured
 * sections, then Fix this first for the Following list, or else the Catalog.
 * The box searches everything (`/search`); while the list shows an Advisory
 * search (`?q=`), only the box stays, so the results are not buried.
 */
export function LatestOverview({ searching }: { searching: boolean }) {
  return (
    <div className="space-y-4">
      <SiteSearchForm />
      {!searching && <WaysInAndFixFirst />}
      {!searching && <BreakingStrip />}
    </div>
  );
}

function WaysInAndFixFirst() {
  const featured = topLevelCategories(useCategories().data?.items ?? []).filter((c) => c.featured);
  const followed = useFollowed();
  const { vendors } = followed;
  const products = followed.products.slice(0, MAX_PRODUCTS_PER_REQUEST);
  const following = products.length > 0 || vendors.length > 0;
  const params = following
    ? scopeParams({ products, vendors })
    : new URLSearchParams({ catalog: "true" });
  params.set("limit", FIX_FIRST_SHOWN);
  return (
    <>
      {/* A failed Categories request leaves the link; the header menu says why (ADR-0058). */}
      <div className="flex flex-wrap items-center gap-2">
        {featured.length > 0 && <CategoryLinks label="Featured Categories" categories={featured} />}
        <Link to="/categories" className="inline-flex min-h-target items-center text-accent">
          All Categories
        </Link>
      </div>
      <PageSection title="Fix this first">
        <p className="text-text-secondary text-xs">
          {!following && "Across every Product in the Catalog."}
          {following &&
            (followed.products.length > products.length
              ? `Across your Vendors and the first ${MAX_PRODUCTS_PER_REQUEST} Products you Follow.`
              : "Across what you Follow.")}
        </p>
        <FixFirstList
          params={params}
          empty={
            following
              ? "No Advisories affect what you Follow yet."
              : "No Advisories affect a Product in the Catalog yet."
          }
        />
      </PageSection>
    </>
  );
}
